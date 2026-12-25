/**
 * RAS API Worker.
 *
 * 데이터 모델은 그대로 JSON 블롭으로 D1에 저장한다(IndexedDB 시절 구조와 1:1) —
 * src/lib/types.ts가 여전히 유일한 정본이며, 서버는 재모델링하지 않는다.
 * 사진은 R2에 원본 그대로 저장하고(프런트엔드가 이미 업로드 전 리사이즈함),
 * photo_meta 테이블에 크기·생성일만 별도로 남겨 저장소 화면 집계에 쓴다.
 *
 * 로그인은 아이디·비밀번호(HMAC 서명 세션 쿠키) 또는 비밀번호 없는 게스트
 * 세션(sub: "guest") 둘 중 하나다. 게스트는 설정(settings.permissions)에서
 * 켠 항목만 쓸 수 있고, 관리 기능(설정 변경·백업·초기화)은 항상 막힌다.
 */
import { Hono, type Context, type MiddlewareHandler } from "hono";
import { cors } from "hono/cors";
import { extendSession, login, loginGuest, logout, readSession } from "./auth";
import { DEFAULT_SETTINGS, withDefaults, type AppSettings } from "../src/lib/settings";
import type { PriorityAction, StopWork, Survey, Training, TrainingAttendee } from "../src/lib/types";
import { handSignaturesComplete, type JobAssessment, type JobParticipant } from "../src/lib/jobAssessment";
import { isEducation, routineFullySigned, type Education, type RoutineDoc, type Tbm, type TbmParticipant } from "../src/lib/routine";
import type { Bindings } from "./bindings";
import { runDailyDigest } from "./digest";
import { sendPush } from "./push";
import { backfillSurveysFromNotes } from "./backfillSurveys";
import { aiHazard, aiSimilar } from "./ai";
import { checkRoutes, checkTokenFor, linkRoutes, viewRoutes } from "./link";

type Variables = { role: "admin" | "guest" };

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use("/api/*", cors());

/* ── 로그인 (SSM과 같은 방식: 아이디·비밀번호 + 서명 세션 쿠키 / 게스트) ── */
app.post("/api/auth/login", login);
app.post("/api/auth/login-guest", loginGuest);
app.post("/api/auth/logout", logout);

const PUBLIC_PATHS = new Set(["/api/check", "/api/auth/login", "/api/auth/login-guest", "/api/auth/logout", "/api/auth/notice"]);
/* 로그인 화면 공지사항 — 로그인 전에 보여야 하므로 공개, 공지 문구만 내려준다 */
app.get("/api/auth/notice", async (c) => {
  const row = await c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
  let notice = "";
  try { const v = row ? JSON.parse(row.data).loginNotice : ""; notice = typeof v === "string" ? v.slice(0, 2000) : ""; } catch { /* 무시 */ }
  return c.json({ notice }, 200, { "cache-control": "no-store" });
});

/* BP 안전포털 연계(worker/link.ts) — 로그인 대신 연계 비밀키·보기 토큰으로 스스로 확인한다 */
app.all("/api/link/*", (c) => linkRoutes(c as never));
app.get("/api/view/*", (c) => viewRoutes(c as never));
app.get("/api/check", (c) => checkRoutes(c as never));

/** 로그인·로그아웃을 제외한 모든 /api/*는 유효한 세션이 있어야 통과한다 */
app.use("/api/*", async (c, next) => {
  if (PUBLIC_PATHS.has(c.req.path) || c.req.path.startsWith("/api/link/") || c.req.path.startsWith("/api/view/")) return next();
  const session = await readSession(c);
  if (!session) return c.json({ error: "로그인이 필요합니다." }, 401);
  c.set("role", session.sub === "guest" ? "guest" : "admin");
  await next();
});

/**
 * 게스트는 켜진 권한만, 관리자는 항상 통과.
 *
 * 저장된 설정에 없는 키는 **프런트와 같은 기본값**으로 채운다(DEFAULT_SETTINGS).
 * 안 그러면 권한을 새로 추가할 때 프런트는 기본값을 보고 버튼을 열어 주는데
 * 서버는 undefined를 보고 403을 내는 불일치가 생긴다(실제로 겪은 문제).
 */
async function loadPermissions(db: D1Database): Promise<Record<string, boolean>> {
  const row = await db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
  const parsed = row ? (JSON.parse(row.data) as { permissions?: Record<string, boolean> }) : null;
  return { ...DEFAULT_SETTINGS.permissions, ...(parsed?.permissions ?? {}) };
}

type PermissionKey = "edit" | "delete" | "photo" | "survey" | "stopwork" | "jobAssessment" | "routine" | "education";

/** 나열한 권한 중 **하나라도** 켜져 있으면 통과한다 */
function requirePermission(...keys: PermissionKey[]): MiddlewareHandler<{ Bindings: Bindings; Variables: Variables }> {
  return async (c, next) => {
    if (c.get("role") !== "guest") return next();
    const permissions = await loadPermissions(c.env.ras_db);
    if (!keys.some((k) => permissions[k])) return c.json({ error: "게스트 계정에는 이 권한이 없습니다." }, 403);
    await next();
  };
}

/** 관리자 전용 — 게스트는 설정 변경·백업·초기화를 절대 할 수 없다 */
const adminOnly: MiddlewareHandler<{ Bindings: Bindings; Variables: Variables }> = async (c, next) => {
  if (c.get("role") !== "admin") return c.json({ error: "관리자만 사용할 수 있습니다." }, 403);
  await next();
};

app.get("/api/auth/status", async (c) => {
  const session = await readSession(c);
  return c.json({ authenticated: !!session, username: session?.sub });
});

/* ── 신원(대시보드 사이드바 표시용) ─────────────────────────── */
app.get("/api/identity", async (c) => {
  const session = await readSession(c);
  if (!session) return c.json({ authenticated: false });
  return c.json({ authenticated: true, name: session.sub, role: session.sub === "guest" ? "guest" : "admin", exp: session.exp });
});
app.post("/api/auth/extend", (c) => extendSession(c));

/**
 * 문서가 새로 등록될 때(즉 이 id가 처음 생길 때) 바로 보낼 알림.
 * 설문지 제출·작업중지·우선조치 신규 접수처럼 "일어난 즉시 아는 게 의미 있는" 것만 여기 쓴다.
 * 기한 임박처럼 시간이 지나야 판단되는 조건은 여기가 아니라 매일 08시 요약(digest.ts)이 맡는다.
 */
type NotifyOnCreate<T> = {
  /** settings.notifications의 어느 스위치를 볼지 */
  settingKey: keyof AppSettings["notifications"];
  view: string;
  title: (doc: T) => string;
  body: (doc: T) => string;
};

/* ── 공용: JSON 문서 컬렉션(assessments / hazard_infos) ──────── */
function collection<T extends { id: string } = Record<string, unknown> & { id: string }>(
  table: "assessments" | "hazard_infos" | "inspections" | "surveys" | "stop_works" | "priority_actions" | "trainings" | "annual_plans" | "job_assessments" | "routine_assessments" | "near_misses" | "cert_reviews",
  /** 이 컬렉션을 쓰기 위해 필요한 권한. 설문지는 전역 편집권한과 분리해 survey로 연다 */
  perms: { write: PermissionKey[]; remove: PermissionKey[] } = { write: ["edit"], remove: ["delete"] },
  notifyOnCreate?: NotifyOnCreate<T>,
  /**
   * 저장된 문서에서 **반드시 지켜야 할 값**을 새 본문 위에 다시 얹는다.
   * 화면에서 문서를 열어 둔 채 다른 사람이 값을 바꾸면(교육 실시서의 서명이 그렇다)
   * 나중에 누른 저장이 그 값을 통째로 지운다 — 그 사고를 서버에서 막는다.
   */
  preserve?: (incoming: Record<string, unknown>, stored: Record<string, unknown>) => Record<string, unknown>,
) {
  const r = new Hono<{ Bindings: Bindings; Variables: Variables }>();
  // 작업 위험성평가 — 2026-11-18부터 승인자 서명까지 다 모여야 자동 잠금. 그 전 기준으로 저절로 잠긴 문서는 읽을 때 풀어 둔다
  const relock = (d: Record<string, unknown>) =>
    table === "job_assessments" && d.autoLocked && !handSignaturesComplete(d as unknown as JobAssessment) ? { ...d, locked: false, autoLocked: false } : d;

  r.get("/", async (c) => {
    const { results } = await c.env.ras_db
      .prepare(`SELECT data FROM ${table} ORDER BY updated_at DESC`)
      .all<{ data: string }>();
    return c.json(results.map((row) => relock(JSON.parse(row.data))));
  });

  /**
   * 잠긴 문서는 게스트가 손대지 못한다. 화면에서 버튼을 감추는 건 편의일 뿐이고
   * 여기가 진짜 방어선이다 — 저장된 문서를 직접 읽어 판단하므로 본문에 무엇을
   * 보내든(예: locked를 false로 위조) 통하지 않는다.
   */
  const lockedForGuest = async (c: Context<{ Bindings: Bindings; Variables: Variables }>, id: string) => {
    if (c.get("role") !== "guest") return false;
    const row = await c.env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
    if (!row) return false; // 아직 없는 문서 = 새로 만드는 중
    return (relock(JSON.parse(row.data)) as { locked?: boolean }).locked === true;
  };

  r.put("/:id", requirePermission(...perms.write), async (c) => {
    const id = c.req.param("id");
    if (await lockedForGuest(c, id)) return c.json({ error: "잠긴 문서는 수정할 수 없습니다." }, 403);
    // 새로 만드는 건지(=알림 대상인지) 미리 알아야 하므로 쓰기 전에 존재 여부를 본다
    const existed = notifyOnCreate
      ? !!(await c.env.ras_db.prepare(`SELECT 1 FROM ${table} WHERE id = ?1`).bind(id).first())
      : true;
    let body = await c.req.json<Record<string, unknown>>();
    if (preserve) {
      const row = await c.env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
      if (row) body = preserve(body, JSON.parse(row.data) as Record<string, unknown>);
    }
    const updatedAt = Date.now();
    const doc = { ...body, id, updatedAt };
    await c.env.ras_db
      .prepare(
        `INSERT INTO ${table} (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(id, JSON.stringify(doc), String(body.facility ?? ""), String(body.process ?? ""), updatedAt)
      .run();
    if (notifyOnCreate && !existed) {
      // 응답을 기다리게 하지 않는다 — 알림 발송이 늦어도 저장 자체는 이미 끝났다
      c.executionCtx.waitUntil(
        (async () => {
          const settingsRow = await c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
          const settings = withDefaults(settingsRow ? JSON.parse(settingsRow.data) : null);
          if (!settings.notifications[notifyOnCreate.settingKey]) return;
          const typedDoc = doc as T;
          await sendPush(c.env, {
            title: notifyOnCreate.title(typedDoc),
            body: notifyOnCreate.body(typedDoc),
            view: notifyOnCreate.view,
            id,
          });
        })(),
      );
    }
    return c.json(doc);
  });

  r.delete("/:id", requirePermission(...perms.remove), async (c) => {
    const id = c.req.param("id");
    if (await lockedForGuest(c, id)) return c.json({ error: "잠긴 문서는 삭제할 수 없습니다." }, 403);
    await c.env.ras_db.prepare(`DELETE FROM ${table} WHERE id = ?1`).bind(id).run();
    return c.json({ ok: true });
  });

  return r;
}

/** 작업평가 인쇄물 QR 토큰(2026-12-12) */
app.get("/api/check-token/:id", (c) => checkTokenFor(c as never, c.req.param("id")));
app.route("/api/assessments", collection("assessments"));
app.route("/api/hazardinfos", collection("hazard_infos"));
app.route("/api/inspections", collection("inspections"));
app.route(
  "/api/surveys",
  collection<Survey>("surveys", { write: ["survey"], remove: ["survey"] }, {
    settingKey: "newSurvey",
    view: "surveys",
    title: () => "새 설문지 제출",
    body: (v) => `${v.author || "이름 미상"} · ${v.hazard || "내용 미입력"}`,
  }),
);
// 작업중지권은 근로자가 직접 내는 서식이라 설문지처럼 전용 권한(stopwork)으로 연다.
// 우선조치 요청서는 점검자·본사가 발행하는 문서라 관리자(edit) 몫이다.
app.route(
  "/api/stopworks",
  collection<StopWork>("stop_works", { write: ["stopwork"], remove: ["stopwork"] }, {
    settingKey: "newStopwork",
    view: "stopworks",
    title: () => "작업중지 요청 접수",
    body: (v) => `${v.dept || "소속 미입력"} · ${v.workName || v.process || "작업명 미입력"}`,
  }),
);
// 아차사고·개선요청 제보(2026-11-21) — 근로자가 게스트로 직접 내는 서식이라 작업중지권과 같은 stopwork 권한. 삭제는 관리자(delete)
// 표는 마이그레이션(0011)으로 만들지만, 원격 마이그레이션을 못 돌린 환경에서도 바로 쓰도록 처음 부를 때 한 번 만든다
let nearMissReady: Promise<unknown> | null = null;
app.use("/api/nearmisses/*", async (c, next) => {
  nearMissReady ??= c.env.ras_db.batch([
    c.env.ras_db.prepare("CREATE TABLE IF NOT EXISTS near_misses (id TEXT PRIMARY KEY, data TEXT NOT NULL, facility TEXT NOT NULL DEFAULT '', process TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)"),
    c.env.ras_db.prepare("CREATE INDEX IF NOT EXISTS idx_near_misses_updated ON near_misses(updated_at DESC)"),
  ]).catch((e) => { nearMissReady = null; throw e; });
  await nearMissReady;
  await next();
});
app.route(
  "/api/nearmisses",
  collection<{ id: string; name?: string; location?: string; fields?: string[] }>("near_misses", { write: ["stopwork"], remove: ["delete"] }, {
    settingKey: "newStopwork",
    view: "nearmiss",
    title: () => "아차사고·개선요청 제보 접수",
    body: (v) => `${v.name || "이름 미입력"} · ${v.location || "위치 미입력"}${v.fields?.length ? ` · ${v.fields.join(", ")}` : ""}`,
  }),
);
app.route(
  "/api/priorityactions",
  collection<PriorityAction>("priority_actions", undefined, {
    settingKey: "newStopwork",
    view: "stopworks",
    title: () => "우선조치 요청 발행",
    body: (v) => `${v.site || "사업장 미입력"} · ${v.finding || "확인내용 미입력"}`,
  }),
);

/* ── 이력 관리 · 회의·교육 실시서 ────────────────────────────
   발행·수정은 관리자 몫(기본값이 꺼져 있는 edit 권한)이지만, **서명만은**
   게스트가 로그인만 하면 언제나 남길 수 있다 — 교육장에서 직원이 자기 이름 옆에
   직접 손서명하는 것이 이 서식의 목적이기 때문이다.
   그래서 서명은 문서 전체를 덮어쓰는 PUT이 아니라 아래 전용 경로로만 받는다:
   본문에 무엇을 보내든 **해당 참석자의 서명 한 칸** 말고는 절대 바뀌지 않는다. */
app.post("/api/trainings/:id/sign", async (c) => {
  const id = c.req.param("id");
  const { attendeeId, image } = await c.req.json<{ attendeeId: string; image: string | null }>();

  const row = await c.env.ras_db.prepare("SELECT data FROM trainings WHERE id = ?1").bind(id).first<{ data: string }>();
  if (!row) return c.json({ error: "문서를 찾을 수 없습니다." }, 404);
  const doc = JSON.parse(row.data) as Training;
  // 잠긴 문서는 게스트가 서명도 못 한다(관리자는 계속 가능) — 다른 서식의 잠금과 같은 규칙
  if (doc.locked && c.get("role") === "guest") {
    return c.json({ error: "잠긴 문서에는 서명할 수 없습니다." }, 403);
  }
  const target = doc.attendees.find((a) => a.id === attendeeId);
  if (!target) return c.json({ error: "참석자를 찾을 수 없습니다." }, 404);

  const previous = target.sign;
  if (image) {
    // 서명 그림은 사진과 같은 취급이다 — R2에 넣고 id만 문서에 남긴다.
    // 사진 업로드 권한(/api/photos)에 기대지 않고 여기서 직접 넣는다:
    // 관리자가 그 권한을 꺼 두더라도 서명은 항상 받을 수 있어야 하기 때문이다.
    const comma = image.indexOf(",");
    const meta = image.slice(0, comma);
    const contentType = meta.match(/^data:([^;]+)/)?.[1] ?? "image/png";
    const binary = atob(image.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const signId = crypto.randomUUID();
    await c.env.ras_photos.put(signId, bytes, { httpMetadata: { contentType } });
    // photo_meta에도 반드시 넣는다 — 초기화·고아 정리·용량 계산이 전부 이 표를 본다
    await c.env.ras_db
      .prepare("INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(signId, bytes.byteLength, contentType, Date.now())
      .run();
    target.sign = signId;
    target.signedAt = Date.now();
  } else {
    delete target.sign;
    delete target.signedAt;
  }
  if (previous) {
    // 다시 서명하거나 지우면 옛 그림은 남겨 둘 이유가 없다
    await c.env.ras_photos.delete(previous);
    await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(previous).run();
  }

  doc.updatedAt = Date.now();
  await c.env.ras_db
    .prepare("UPDATE trainings SET data = ?2, updated_at = ?3 WHERE id = ?1")
    .bind(id, JSON.stringify(doc), doc.updatedAt)
    .run();
  return c.json(doc);
});

app.route(
  "/api/trainings",
  collection<Training>("trainings", undefined, undefined, (incoming, stored) => {
    // 관리자가 문서를 열어 둔 사이에 받은 서명을 저장 한 번으로 날리지 않게 지킨다.
    // 참석자를 명단에서 아예 빼면 그 사람은 incoming에 없으므로 정상적으로 사라진다.
    const signs = new Map(
      ((stored.attendees as TrainingAttendee[] | undefined) ?? []).map((a) => [a.id, a]),
    );
    const attendees = ((incoming.attendees as TrainingAttendee[] | undefined) ?? []).map((a) => {
      const kept = signs.get(a.id);
      return a.sign || !kept?.sign ? a : { ...a, sign: kept.sign, signedAt: kept.signedAt };
    });
    return { ...incoming, attendees };
  }),
);

/* ── 이력 관리 · 연간계획표 ─────────────────────────────────
   서명이 없어 특별 취급이 필요 없다 — 기본 권한(edit/delete)으로 그대로 연다 */
app.route("/api/annualplans", collection("annual_plans"));
app.route("/api/certreviews", collection("cert_reviews"));

/* ── 작업 위험성평가 ─────────────────────────────────────────
   실시서와 달리 **등록·수정·서명 전부** 게스트에게 열려 있다(전용 권한 jobAssessment,
   기본 켜짐) — 이 문서는 애초에 작업 현장에서 근로자가 직접 쓰고 관리하는 것이 목적이다.
   그래도 서명은 문서 전체를 덮어쓰는 PUT이 아니라 전용 경로로만 받는다 — 관리자가
   본문을 고치는 동안 온 서명이 저장 한 번에 날아가지 않게 하려는 것이다. */
/**
 * 사람이 잠금 스위치를 직접 움직였으면 '저절로 걸린 잠금' 표시를 뗀다 — 그래야
 * 나중에 서명 하나가 지워져도 관리자가 건 잠금을 우리가 마음대로 풀지 않는다.
 */
function clearManualLock<T extends { locked?: boolean; autoLocked?: boolean }>(next: T, stored: T): T {
  return !!next.locked === !!stored.locked ? next : { ...next, autoLocked: false };
}

/**
 * 서명 접수가 끝난 문서는 저절로 잠근다 — 다 받은 서류에 나중에 손이 닿아
 * 기록이 달라지는 일을 막는다. 지운 서명 때문에 다시 미완이 되면 풀어 준다.
 *
 * 관리자가 손수 건 잠금은 건드리지 않는다(autoLocked가 아니다). 잠금 해제도
 * 관리자 몫이라, 여기서 푸는 것은 **저절로 걸었던 잠금**뿐이다.
 */
function applyAutoLock(doc: { locked?: boolean; autoLocked?: boolean }, complete: boolean): void {
  if (complete) {
    doc.locked = true;
    doc.autoLocked = true;
  } else if (doc.autoLocked) {
    doc.locked = false;
    doc.autoLocked = false;
  }
}

app.post("/api/jobassessments/:id/sign", requirePermission("jobAssessment"), async (c) => {
  const id = c.req.param("id");
  // target: 참여자 id, 또는 평가자·승인자를 가리키는 "evaluator"/"approver"
  const { target, image } = await c.req.json<{ target: string; image: string | null }>();

  const row = await c.env.ras_db
    .prepare("SELECT data FROM job_assessments WHERE id = ?1")
    .bind(id)
    .first<{ data: string }>();
  if (!row) return c.json({ error: "문서를 찾을 수 없습니다." }, 404);
  const doc = JSON.parse(row.data) as JobAssessment;
  // 승인자 서명 전에 예전 기준으로 저절로 잠긴 문서는 풀어서 본다(2026-11-18)
  if (doc.autoLocked && !handSignaturesComplete(doc)) { doc.locked = false; doc.autoLocked = false; }
  if (doc.locked && c.get("role") === "guest") {
    return c.json({ error: "잠긴 문서에는 서명할 수 없습니다." }, 403);
  }

  // 평가자·승인자는 명단이 아니라 문서에 바로 붙은 칸 하나라 참여자와 다른 자리에 쓴다
  let previous: string | undefined;
  let apply: (signId: string | undefined, signedAt: number | undefined) => void;
  if (target === "evaluator") {
    previous = doc.evaluatorSign;
    apply = (signId, signedAt) => {
      doc.evaluatorSign = signId;
      doc.evaluatorSignedAt = signedAt;
    };
  } else if (target === "approver") {
    previous = doc.approvedBySign;
    apply = (signId, signedAt) => {
      doc.approvedBySign = signId;
      doc.approvedBySignedAt = signedAt;
    };
  } else if (target.startsWith("row:")) {
    // 담당자는 참여자 명단이 아니라 세부내역 행마다 이름 칸 하나라 행 id로 가리킨다
    const r = doc.rows.find((r) => r.id === target.slice(4));
    if (!r) return c.json({ error: "세부내역 행을 찾을 수 없습니다." }, 404);
    previous = r.ownerSign;
    apply = (signId, signedAt) => {
      r.ownerSign = signId;
      r.ownerSignedAt = signedAt;
    };
  } else {
    const p = doc.participants.find((p) => p.id === target);
    if (!p) return c.json({ error: "참여자를 찾을 수 없습니다." }, 404);
    previous = p.sign;
    apply = (signId, signedAt) => {
      p.sign = signId;
      p.signedAt = signedAt;
    };
  }

  if (image) {
    const comma = image.indexOf(",");
    const contentType = image.slice(0, comma).match(/^data:([^;]+)/)?.[1] ?? "image/png";
    const binary = atob(image.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const signId = crypto.randomUUID();
    await c.env.ras_photos.put(signId, bytes, { httpMetadata: { contentType } });
    await c.env.ras_db
      .prepare("INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(signId, bytes.byteLength, contentType, Date.now())
      .run();
    apply(signId, Date.now());
  } else {
    apply(undefined, undefined);
  }
  if (previous) {
    await c.env.ras_photos.delete(previous);
    await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(previous).run();
  }

  applyAutoLock(doc, handSignaturesComplete(doc));

  doc.updatedAt = Date.now();
  await c.env.ras_db
    .prepare("UPDATE job_assessments SET data = ?2, updated_at = ?3 WHERE id = ?1")
    .bind(id, JSON.stringify(doc), doc.updatedAt)
    .run();
  return c.json(doc);
});

app.route(
  "/api/jobassessments",
  // 작업평가는 게스트가 직접 등록·수정하는 문서라 전용 권한(jobAssessment)으로 연다 —
  // 설문지·작업중지권과 같은 방식이다(관리자의 일반 edit/delete와 분리)
  collection<JobAssessment>("job_assessments", { write: ["jobAssessment"], remove: ["jobAssessment"] }, undefined, (incoming, stored) => {
    // 관리자가 문서를 열어 둔 사이에 받은 서명을 저장 한 번으로 날리지 않게 지킨다
    const signs = new Map(((stored.participants as JobParticipant[] | undefined) ?? []).map((p) => [p.id, p]));
    const participants = ((incoming.participants as JobParticipant[] | undefined) ?? []).map((p) => {
      const kept = signs.get(p.id);
      return p.sign || !kept?.sign ? p : { ...p, sign: kept.sign, signedAt: kept.signedAt };
    });
    // 담당자 서명(행마다)도 같은 이유로 지킨다
    const rowSigns = new Map(
      ((stored.rows as JobAssessment["rows"] | undefined) ?? []).map((r) => [r.id, r]),
    );
    const rows = ((incoming.rows as JobAssessment["rows"] | undefined) ?? []).map((r) => {
      const kept = rowSigns.get(r.id);
      return r.ownerSign || !kept?.ownerSign ? r : { ...r, ownerSign: kept.ownerSign, ownerSignedAt: kept.ownerSignedAt };
    });
    const next = { ...incoming, participants, rows } as JobAssessment;
    // 평가자·승인자 서명도 같은 이유로 지킨다
    if (!next.evaluatorSign && (stored as JobAssessment).evaluatorSign) {
      next.evaluatorSign = (stored as JobAssessment).evaluatorSign;
      next.evaluatorSignedAt = (stored as JobAssessment).evaluatorSignedAt;
    }
    if (!next.approvedBySign && (stored as JobAssessment).approvedBySign) {
      next.approvedBySign = (stored as JobAssessment).approvedBySign;
      next.approvedBySignedAt = (stored as JobAssessment).approvedBySignedAt;
    }
    return clearManualLock(next, stored as JobAssessment);
  }),
);

/** 서명이 달린 한 줄의 공통 모양 — TBM 참석자와 일일교육 참석자가 이만큼은 같다 */
type SignedRow = { id: string; sign?: string; signedAt?: number };

/* ── 상시평가 (TBM · 일일교육) ────────────────────────────────
   TBM은 등록·수정·삭제·서명 전부 게스트에게 열려 있다(전용 권한 routine, 기본
   켜짐). 일일교육은 등록·수정·삭제만 별도 권한(education, 기본 꺼짐 — 관리자
   전용)으로 가르고, 서명은 그대로 routine을 쓴다 — 참석자가 직접 서명하는
   것까지 막을 이유는 없어서다(routineAssessmentsRouter가 등록·수정·삭제를 맡는다).
   서명은 본문을 덮어쓰는 PUT이 아니라 전용 경로로 받는다. target은 참석자 id,
   또는 TBM 리더를 가리키는 "leader". */
app.post("/api/routineassessments/:id/sign", requirePermission("routine"), async (c) => {
  const id = c.req.param("id");
  const { target, image } = await c.req.json<{ target: string; image: string | null }>();

  const row = await c.env.ras_db
    .prepare("SELECT data FROM routine_assessments WHERE id = ?1")
    .bind(id)
    .first<{ data: string }>();
  if (!row) return c.json({ error: "문서를 찾을 수 없습니다." }, 404);
  const doc = JSON.parse(row.data) as RoutineDoc;
  if (doc.locked && c.get("role") === "guest") {
    return c.json({ error: "잠긴 문서에는 서명할 수 없습니다." }, 403);
  }

  let previous: string | undefined;
  let apply: (signId: string | undefined, signedAt: number | undefined) => void;
  if (isEducation(doc)) {
    // 일일교육은 서명칸이 참석자 명단뿐이다(리더 같은 별도 칸이 없다)
    const a = (doc as Education).attendees.find((x) => x.id === target);
    if (!a) return c.json({ error: "참석자를 찾을 수 없습니다." }, 404);
    previous = a.sign;
    apply = (signId, signedAt) => {
      a.sign = signId;
      a.signedAt = signedAt;
    };
  } else if (target === "leader") {
    previous = doc.leaderSign;
    apply = (signId, signedAt) => {
      doc.leaderSign = signId;
      doc.leaderSignedAt = signedAt;
    };
  } else {
    const p = doc.participants.find((x) => x.id === target);
    if (!p) return c.json({ error: "참석자를 찾을 수 없습니다." }, 404);
    previous = p.sign;
    apply = (signId, signedAt) => {
      p.sign = signId;
      p.signedAt = signedAt;
    };
  }

  if (image) {
    const comma = image.indexOf(",");
    const contentType = image.slice(0, comma).match(/^data:([^;]+)/)?.[1] ?? "image/png";
    const binary = atob(image.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
    const signId = crypto.randomUUID();
    await c.env.ras_photos.put(signId, bytes, { httpMetadata: { contentType } });
    await c.env.ras_db
      .prepare("INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4)")
      .bind(signId, bytes.byteLength, contentType, Date.now())
      .run();
    apply(signId, Date.now());
  } else {
    apply(undefined, undefined);
  }
  if (previous) {
    await c.env.ras_photos.delete(previous);
    await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(previous).run();
  }

  applyAutoLock(doc, routineFullySigned(doc));

  doc.updatedAt = Date.now();
  await c.env.ras_db
    .prepare("UPDATE routine_assessments SET data = ?2, updated_at = ?3 WHERE id = ?1")
    .bind(id, JSON.stringify(doc), doc.updatedAt)
    .run();
  return c.json(doc);
});

/**
 * 상시평가 전용 라우터 — TBM과 일일교육이 **등록·수정·삭제 권한을 따로** 쓴다
 * (일일교육은 관리자 전용이 기본값이다). 공용 collection()은 표 하나에 권한 하나만
 * 걸 수 있어서, 여기서는 문서(TBM은 body에서, 삭제는 저장된 데이터에서)의 kind를 보고
 * 그때그때 routine/education 중 맞는 권한을 검사한다. 서명(/sign 경로)은 관여하지
 * 않는다 — 참석자가 직접 서명하는 것은 그대로 routine 권한(기본 켜짐)을 쓴다.
 */
function routineAssessmentsRouter(
  preserve: (incoming: Record<string, unknown>, stored: Record<string, unknown>) => Record<string, unknown>,
) {
  const r = new Hono<{ Bindings: Bindings; Variables: Variables }>();
  const table = "routine_assessments";

  const permissionFor = (kind: unknown): PermissionKey => (kind === "education" ? "education" : "routine");

  /** 게스트일 때만 실제로 검사한다 — 관리자는 항상 통과(requirePermission과 같은 규칙) */
  const checkWrite = async (
    c: Context<{ Bindings: Bindings; Variables: Variables }>,
    kind: unknown,
  ): Promise<Response | null> => {
    if (c.get("role") !== "guest") return null;
    const permissions = await loadPermissions(c.env.ras_db);
    if (!permissions[permissionFor(kind)]) return c.json({ error: "게스트 계정에는 이 권한이 없습니다." }, 403);
    return null;
  };

  const lockedForGuest = async (c: Context<{ Bindings: Bindings; Variables: Variables }>, id: string) => {
    if (c.get("role") !== "guest") return false;
    const row = await c.env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
    if (!row) return false;
    return (JSON.parse(row.data) as { locked?: boolean }).locked === true;
  };

  r.get("/", async (c) => {
    const { results } = await c.env.ras_db
      .prepare(`SELECT data FROM ${table} ORDER BY updated_at DESC`)
      .all<{ data: string }>();
    return c.json(results.map((row) => JSON.parse(row.data)));
  });

  r.put("/:id", async (c) => {
    const id = c.req.param("id");
    let body = await c.req.json<Record<string, unknown>>();
    const denied = await checkWrite(c, body.kind);
    if (denied) return denied;
    if (await lockedForGuest(c, id)) return c.json({ error: "잠긴 문서는 수정할 수 없습니다." }, 403);
    const row = await c.env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
    if (row) body = preserve(body, JSON.parse(row.data) as Record<string, unknown>);
    const updatedAt = Date.now();
    const doc = { ...body, id, updatedAt };
    await c.env.ras_db
      .prepare(
        `INSERT INTO ${table} (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(id, JSON.stringify(doc), String(body.facility ?? ""), String(body.process ?? ""), updatedAt)
      .run();
    return c.json(doc);
  });

  r.delete("/:id", async (c) => {
    const id = c.req.param("id");
    const row = await c.env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
    const kind = row ? (JSON.parse(row.data) as { kind?: string }).kind : undefined;
    const denied = await checkWrite(c, kind);
    if (denied) return denied;
    if (await lockedForGuest(c, id)) return c.json({ error: "잠긴 문서는 삭제할 수 없습니다." }, 403);
    await c.env.ras_db.prepare(`DELETE FROM ${table} WHERE id = ?1`).bind(id).run();
    return c.json({ ok: true });
  });

  return r;
}

app.route(
  "/api/routineassessments",
  routineAssessmentsRouter((incoming, stored) => {
    /* 관리자가 문서를 열어 둔 사이에 받은 서명을 저장 한 번으로 날리지 않게 지킨다.
       서명이 담긴 자리가 종류마다 다르다 — TBM은 participants(+리더), 일일교육은 attendees. */
    const key = incoming.kind === "education" ? "attendees" : "participants";
    const signs = new Map(((stored[key] as SignedRow[] | undefined) ?? []).map((p) => [p.id, p]));
    const people = ((incoming[key] as SignedRow[] | undefined) ?? []).map((p) => {
      const kept = signs.get(p.id);
      return p.sign || !kept?.sign ? p : { ...p, sign: kept.sign, signedAt: kept.signedAt };
    });
    const next = { ...incoming, [key]: people } as RoutineDoc;
    if (next.kind !== "education" && !next.leaderSign && (stored as Tbm).leaderSign) {
      next.leaderSign = (stored as Tbm).leaderSign;
      next.leaderSignedAt = (stored as Tbm).leaderSignedAt;
    }
    return clearManualLock(next, stored as RoutineDoc);
  }),
);

/* ── 설정 (단일 레코드) ────────────────────────────────────── */
/* ── AI 도우미 (worker/ai.ts) — 글을 쓸 수 있는 사람만 ─────────── */
app.post("/api/ai/hazard", requirePermission("photo", "survey", "stopwork", "edit"), (c) => aiHazard(c as never));
app.post("/api/ai/similar", requirePermission("photo", "survey", "stopwork", "edit"), (c) => aiSimilar(c as never));

/** 작업평가 목록의 'BP' 칩 — BP에 연결된 작업평가 id 목록(worker/link.ts의 bp-links가 채운다) */
app.get("/api/bp-links", async (c) => {
  const row = await c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'bp_links'").first<{ data: string }>();
  return c.json(row ? (JSON.parse(row.data) as string[]) : []);
});

app.get("/api/settings", async (c) => {
  const row = await c.env.ras_db
    .prepare("SELECT data FROM settings WHERE id = 'app'")
    .first<{ data: string }>();
  return c.json(row ? JSON.parse(row.data) : null);
});

app.put("/api/settings", adminOnly, async (c) => {
  const body = await c.req.json();
  const updatedAt = Date.now();
  const doc = { ...body, updatedAt };
  await c.env.ras_db
    .prepare(
      `INSERT INTO settings (id, data, updated_at) VALUES ('app', ?1, ?2)
       ON CONFLICT(id) DO UPDATE SET data = ?1, updated_at = ?2`,
    )
    .bind(JSON.stringify(doc), updatedAt)
    .run();
  return c.json(doc);
});

/* ── 웹 푸시 구독 ───────────────────────────────────────────
   구독·해제는 관리자 전용이다(알림도 관리자만 받는다 — 게스트는 대상이 아니다). */
app.get("/api/push/vapid-key", adminOnly, async (c) => {
  if (!c.env.VAPID_PUBLIC_KEY) return c.json({ error: "푸시 키가 설정되지 않았습니다." }, 501);
  return c.json({ publicKey: c.env.VAPID_PUBLIC_KEY });
});

app.post("/api/push/subscribe", adminOnly, async (c) => {
  const body = await c.req.json<{ endpoint: string; keys: { p256dh: string; auth: string } }>();
  if (!body.endpoint || !body.keys?.p256dh || !body.keys?.auth) {
    return c.json({ error: "구독 정보가 올바르지 않습니다." }, 400);
  }
  await c.env.ras_db
    .prepare(
      `INSERT INTO push_subscriptions (endpoint, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4)
       ON CONFLICT(endpoint) DO UPDATE SET p256dh = ?2, auth = ?3`,
    )
    .bind(body.endpoint, body.keys.p256dh, body.keys.auth, Date.now())
    .run();
  return c.json({ ok: true });
});

app.delete("/api/push/subscribe", adminOnly, async (c) => {
  const { endpoint } = await c.req.json<{ endpoint: string }>();
  await c.env.ras_db.prepare("DELETE FROM push_subscriptions WHERE endpoint = ?1").bind(endpoint).run();
  return c.json({ ok: true });
});

/** 설정 화면의 '테스트 알림 보내기' — 이 기기가 실제로 알림을 받는지 바로 확인할 수 있다 */
app.post("/api/push/test", adminOnly, async (c) => {
  const result = await sendPush(c.env, {
    title: "RAS 테스트 알림",
    body: "이 알림이 보이면 설정이 정상입니다.",
    view: "settings",
  });
  return c.json(result);
});

/** 매일 08시를 안 기다리고 지금 바로 기한·장기미해제를 검사해서 보낸다(운영·점검용) */
app.post("/api/push/run-digest", adminOnly, async (c) => {
  await runDailyDigest(c.env);
  return c.json({ ok: true });
});

/**
 * 위험성평가표에 엑셀로 일괄 입력되면서 비고에 '설문'이라고만 남고 실제 설문지로는
 * 등록되지 않았던 옛 행을 지금 [의견청취 → 설문지]로 등록한다(설정 화면 버튼).
 * 몇 번을 다시 눌러도 안전하다 — 이미 등록된 행은 자동으로 건너뛴다.
 */
app.post("/api/admin/backfill-surveys", adminOnly, async (c) => {
  const result = await backfillSurveysFromNotes(c.env);
  return c.json(result);
});

/* ── 사진 (R2) ──────────────────────────────────────────────
   업로드 시 서버에서 새 id를 발급한다 — 클라이언트가 id를 정하지 않는다. */
app.post("/api/photos", requirePermission("photo", "survey", "stopwork", "edit"), async (c) => {
  const body = await c.req.arrayBuffer();
  if (body.byteLength === 0) return c.json({ error: "빈 파일입니다" }, 400);
  const id = crypto.randomUUID();
  const contentType = c.req.header("content-type") || "image/jpeg";
  await c.env.ras_photos.put(id, body, { httpMetadata: { contentType } });
  await c.env.ras_db
    .prepare("INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(id, body.byteLength, contentType, Date.now())
    .run();
  return c.json({ id, size: body.byteLength });
});

app.get("/api/photos/:id", async (c) => {
  const obj = await c.env.ras_photos.get(c.req.param("id"));
  if (!obj) return c.notFound();
  return new Response(obj.body, {
    headers: {
      "content-type": obj.httpMetadata?.contentType ?? "image/jpeg",
      "cache-control": "private, max-age=31536000, immutable",
    },
  });
});

app.delete("/api/photos/:id", requirePermission("photo", "survey", "stopwork", "edit"), async (c) => {
  const id = c.req.param("id");
  await c.env.ras_photos.delete(id);
  await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(id).run();
  return c.json({ ok: true });
});

/** 사용 중인(참조된) 사진 id 목록을 받아 그 외의 것을 정리한다 */
app.post("/api/photos/cleanup", adminOnly, async (c) => {
  const { used } = await c.req.json<{ used: string[] }>();
  const usedSet = new Set(used);
  const { results } = await c.env.ras_db.prepare("SELECT id FROM photo_meta").all<{ id: string }>();
  let removed = 0;
  for (const row of results) {
    if (!usedSet.has(row.id)) {
      await c.env.ras_photos.delete(row.id);
      await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(row.id).run();
      removed += 1;
    }
  }
  return c.json({ removed });
});

/* ── 저장소 사용량 ──────────────────────────────────────────── */
app.get("/api/storage", adminOnly, async (c) => {
  const row = await c.env.ras_db
    .prepare("SELECT COUNT(*) as n, COALESCE(SUM(size), 0) as bytes FROM photo_meta")
    .first<{ n: number; bytes: number }>();
  return c.json({ photoCount: row?.n ?? 0, photoBytes: row?.bytes ?? 0 });
});

/** 큰 바이너리를 base64로 — String.fromCharCode(...전체배열)은 인자 개수 한도를 넘겨
    사진 한 장(수십~수백 KB)만 돼도 터진다. 그래서 조각내서 이어 붙인다. */
function toBase64(buf: ArrayBuffer): string {
  const bytes = new Uint8Array(buf);
  const CHUNK = 0x8000; // 32KB씩
  let binary = "";
  for (let i = 0; i < bytes.length; i += CHUNK) {
    binary += String.fromCharCode(...bytes.subarray(i, i + CHUNK));
  }
  return btoa(binary);
}

/* ── 전체 백업 · 복원 ───────────────────────────────────────── */
app.get("/api/backup", adminOnly, async (c) => {
  // 아차사고 제보도 백업에 넣는다(2026-12-22 — 예전엔 빠져 있었다). 표가 아직 없으면 만든다
  await c.env.ras_db.prepare("CREATE TABLE IF NOT EXISTS near_misses (id TEXT PRIMARY KEY, data TEXT NOT NULL, facility TEXT NOT NULL DEFAULT '', process TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)").run();
  const nearMisses = await c.env.ras_db.prepare("SELECT data FROM near_misses").all<{ data: string }>();
  const [assessments, hazardInfos, inspections, surveys, stopWorks, priorityActions, trainings, annualPlans, jobAssessments, settingsRow] =
    await Promise.all([
      c.env.ras_db.prepare("SELECT data FROM assessments").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM hazard_infos").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM inspections").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM surveys").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM stop_works").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM priority_actions").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM trainings").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM annual_plans").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM job_assessments").all<{ data: string }>(),
      c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>(),
    ]);

  const usedPhotoIds = new Set<string>();
  for (const row of assessments.results) {
    const a = JSON.parse(row.data) as { rows?: { beforePhoto?: string; afterPhoto?: string }[] };
    for (const r of a.rows ?? []) {
      if (r.beforePhoto) usedPhotoIds.add(r.beforePhoto);
      if (r.afterPhoto) usedPhotoIds.add(r.afterPhoto);
    }
  }
  for (const row of inspections.results) {
    const i = JSON.parse(row.data) as { items?: { photo?: string }[] };
    for (const it of i.items ?? []) if (it.photo) usedPhotoIds.add(it.photo);
  }
  for (const row of surveys.results) {
    const v = JSON.parse(row.data) as { photos?: string[] };
    for (const id of v.photos ?? []) usedPhotoIds.add(id);
  }
  // 작업중지·우선조치는 사진뿐 아니라 **서명 이미지**도 R2에 있다 — 빠뜨리면 정리 때 지워진다
  for (const row of stopWorks.results) {
    const v = JSON.parse(row.data) as { photos?: string[]; requesterSign?: string };
    for (const id of v.photos ?? []) usedPhotoIds.add(id);
    if (v.requesterSign) usedPhotoIds.add(v.requesterSign);
  }
  for (const row of priorityActions.results) {
    const v = JSON.parse(row.data) as { photos?: string[]; issuerSign?: string; coopSign?: string };
    for (const id of v.photos ?? []) usedPhotoIds.add(id);
    if (v.issuerSign) usedPhotoIds.add(v.issuerSign);
    if (v.coopSign) usedPhotoIds.add(v.coopSign);
  }
  // 작업평가도 참여자 서명이 사람 수만큼 있다
  for (const row of jobAssessments.results) {
    const v = JSON.parse(row.data) as { participants?: { sign?: string }[] };
    for (const p of v.participants ?? []) if (p.sign) usedPhotoIds.add(p.sign);
  }
  // 회의·교육 실시서는 현장 사진 + **참석자 서명이 사람 수만큼** 있다
  for (const row of trainings.results) {
    const v = JSON.parse(row.data) as { photos?: string[]; attendees?: { sign?: string }[] };
    for (const id of v.photos ?? []) usedPhotoIds.add(id);
    for (const a of v.attendees ?? []) if (a.sign) usedPhotoIds.add(a.sign);
  }

  // 아차사고 — 현장사진(전·후·추가)과 요청인 서명
  for (const row of nearMisses.results) {
    const v = JSON.parse(row.data) as { beforePhoto?: string; afterPhoto?: string; morePhotos?: string[]; donePhoto?: string; sign?: string };
    for (const id of [v.beforePhoto, v.afterPhoto, ...(v.morePhotos ?? []), v.donePhoto, v.sign]) if (id) usedPhotoIds.add(id);
  }

  const photos: Record<string, string> = {};
  for (const id of usedPhotoIds) {
    const obj = await c.env.ras_photos.get(id);
    if (!obj) continue;
    const ct = obj.httpMetadata?.contentType ?? "image/jpeg";
    photos[id] = `data:${ct};base64,${toBase64(await obj.arrayBuffer())}`;
  }

  return c.json({
    version: 4,
    assessments: assessments.results.map((r) => JSON.parse(r.data)),
    hazardInfos: hazardInfos.results.map((r) => JSON.parse(r.data)),
    inspections: inspections.results.map((r) => JSON.parse(r.data)),
    surveys: surveys.results.map((r) => JSON.parse(r.data)),
    stopWorks: stopWorks.results.map((r) => JSON.parse(r.data)),
    priorityActions: priorityActions.results.map((r) => JSON.parse(r.data)),
    trainings: trainings.results.map((r) => JSON.parse(r.data)),
    annualPlans: annualPlans.results.map((r) => JSON.parse(r.data)),
    jobAssessments: jobAssessments.results.map((r) => JSON.parse(r.data)),
    nearMisses: nearMisses.results.map((r) => JSON.parse(r.data)),
    settings: settingsRow ? JSON.parse(settingsRow.data) : undefined,
    photos,
  });
});

app.post("/api/backup/restore", adminOnly, async (c) => {
  const data = await c.req.json<{
    assessments?: { id: string; facility?: string; process?: string }[];
    hazardInfos?: { id: string; facility?: string; process?: string }[];
    inspections?: { id: string; facility?: string; process?: string }[];
    surveys?: { id: string; process?: string }[];
    stopWorks?: { id: string; dept?: string; workName?: string }[];
    priorityActions?: { id: string; site?: string }[];
    trainings?: { id: string; kind?: string; place?: string }[];
    annualPlans?: { id: string; year?: number }[];
    jobAssessments?: { id: string; mainCategory?: string }[];
    nearMisses?: { id: string; dept?: string; location?: string }[];
    settings?: Record<string, unknown>;
    photos?: Record<string, string>;
  }>();

  const now = Date.now();

  if (data.nearMisses?.length) {
    await c.env.ras_db.prepare("CREATE TABLE IF NOT EXISTS near_misses (id TEXT PRIMARY KEY, data TEXT NOT NULL, facility TEXT NOT NULL DEFAULT '', process TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)").run();
    for (const v of data.nearMisses) {
      await c.env.ras_db
        .prepare(
          `INSERT INTO near_misses (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
        )
        .bind(v.id, JSON.stringify(v), v.dept ?? "", v.location ?? "", now)
        .run();
    }
  }

  for (const v of data.jobAssessments ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO job_assessments (id, data, facility, process, updated_at) VALUES (?1, ?2, '', ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET data = ?2, process = ?3, updated_at = ?4`,
      )
      .bind(v.id, JSON.stringify(v), v.mainCategory ?? "", now)
      .run();
  }

  for (const v of data.annualPlans ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO annual_plans (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, '', ?4)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, updated_at = ?4`,
      )
      .bind(v.id, JSON.stringify(v), String(v.year ?? ""), now)
      .run();
  }

  for (const v of data.trainings ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO trainings (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(v.id, JSON.stringify(v), v.kind ?? "", v.place ?? "", now)
      .run();
  }

  for (const a of data.assessments ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO assessments (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(a.id, JSON.stringify(a), a.facility ?? "", a.process ?? "", now)
      .run();
  }

  for (const h of data.hazardInfos ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO hazard_infos (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(h.id, JSON.stringify(h), h.facility ?? "", h.process ?? "", now)
      .run();
  }

  for (const i of data.inspections ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO inspections (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(i.id, JSON.stringify(i), i.facility ?? "", i.process ?? "", now)
      .run();
  }

  for (const v of data.surveys ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO surveys (id, data, facility, process, updated_at) VALUES (?1, ?2, '', ?3, ?4)
         ON CONFLICT(id) DO UPDATE SET data = ?2, process = ?3, updated_at = ?4`,
      )
      .bind(v.id, JSON.stringify(v), v.process ?? "", now)
      .run();
  }

  for (const v of data.stopWorks ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO stop_works (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
      )
      .bind(v.id, JSON.stringify(v), v.dept ?? "", v.workName ?? "", now)
      .run();
  }

  for (const v of data.priorityActions ?? []) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO priority_actions (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, '', ?4)
         ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, updated_at = ?4`,
      )
      .bind(v.id, JSON.stringify(v), v.site ?? "", now)
      .run();
  }

  if (data.settings) {
    await c.env.ras_db
      .prepare(
        `INSERT INTO settings (id, data, updated_at) VALUES ('app', ?1, ?2)
         ON CONFLICT(id) DO UPDATE SET data = ?1, updated_at = ?2`,
      )
      .bind(JSON.stringify(data.settings), now)
      .run();
  }

  for (const [id, dataUrl] of Object.entries(data.photos ?? {})) {
    const existing = await c.env.ras_photos.head(id);
    if (existing) continue; // 이미 있으면 건너뛴다(같은 사진 재업로드 방지)
    const m = dataUrl.match(/^data:(.+?);base64,(.+)$/);
    if (!m) continue;
    const [, contentType, b64] = m;
    const bytes = Uint8Array.from(atob(b64), (ch) => ch.charCodeAt(0));
    await c.env.ras_photos.put(id, bytes, { httpMetadata: { contentType } });
    await c.env.ras_db
      .prepare(
        "INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(id) DO NOTHING",
      )
      .bind(id, bytes.byteLength, contentType, now)
      .run();
  }

  return c.json({ assessments: data.assessments?.length ?? 0 });
});

/* ── 전체 초기화 ────────────────────────────────────────────── */
app.post("/api/wipe", adminOnly, async (c) => {
  const { results } = await c.env.ras_db.prepare("SELECT id FROM photo_meta").all<{ id: string }>();
  for (const row of results) await c.env.ras_photos.delete(row.id);
  await c.env.ras_db.batch([
    c.env.ras_db.prepare("DELETE FROM assessments"),
    c.env.ras_db.prepare("DELETE FROM hazard_infos"),
    c.env.ras_db.prepare("DELETE FROM inspections"),
    c.env.ras_db.prepare("DELETE FROM surveys"),
    c.env.ras_db.prepare("DELETE FROM stop_works"),
    c.env.ras_db.prepare("DELETE FROM priority_actions"),
    c.env.ras_db.prepare("DELETE FROM trainings"),
    c.env.ras_db.prepare("DELETE FROM annual_plans"),
    c.env.ras_db.prepare("DELETE FROM job_assessments"),
    c.env.ras_db.prepare("DELETE FROM photo_meta"),
    c.env.ras_db.prepare("DELETE FROM push_subscriptions"),
  ]);
  return c.json({ ok: true });
});

export default {
  fetch: app.fetch,
  /** wrangler.toml의 [triggers] crons가 매일 08:00(KST)에 부른다 */
  scheduled: async (_event: ScheduledEvent, env: Bindings) => {
    await runDailyDigest(env);
  },
};
