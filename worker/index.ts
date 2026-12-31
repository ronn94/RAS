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
import { extendSession, login, loginGuest, loginStaff, logout, mySign, readSession, setStaffPassword, staffPassword } from "./auth";
import { DEFAULT_SETTINGS, withDefaults, type AppSettings } from "../src/lib/settings";
import type { PriorityAction, StopWork, Survey, Training, TrainingAttendee } from "../src/lib/types";
import { NO_SIGN_MAX, cleanNoSign, noSignSlots } from "../src/lib/noSign";
import { handSignaturesComplete, type JobAssessment, type JobParticipant } from "../src/lib/jobAssessment";
import { isEducation, routineFullySigned, type Education, type RoutineDoc, type Tbm, type TbmParticipant } from "../src/lib/routine";
import { clearRefusal, jobOwner, nameKey, openSlot, routineOwner, signRefusal, trainingOwner, type SignOwner, type Signer } from "../src/lib/signRule";
import type { Bindings } from "./bindings";
import { runDailyDigest } from "./digest";
import { sendPush } from "./push";
import { myPush, notifyNewSigners, runSignAlert, staffPush } from "./signAlert";
import { backfillSurveysFromNotes } from "./backfillSurveys";
import { aiHazard, aiSimilar } from "./ai";
import { checkRoutes, checkTokenFor, linkRoutes, viewRoutes } from "./link";

type Variables = { role: "admin" | "guest" };

const app = new Hono<{ Bindings: Bindings; Variables: Variables }>();

app.use("/api/*", cors());

/* ── 로그인 (SSM과 같은 방식: 아이디·비밀번호 + 서명 세션 쿠키 / 게스트) ── */
app.post("/api/auth/login", login);
app.post("/api/auth/login-guest", loginGuest);
app.post("/api/auth/login-staff", loginStaff);
app.post("/api/auth/logout", logout);

const PUBLIC_PATHS = new Set(["/api/check", "/api/auth/login", "/api/auth/login-guest", "/api/auth/login-staff", "/api/auth/logout", "/api/auth/notice"]);
/* 로그인 화면 공지사항 — 로그인 전에 보여야 하므로 공개, 공지 문구와 직원 로그인을 쓰는지만 내려준다 */
app.get("/api/auth/notice", async (c) => {
  const row = await c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
  let notice = "";
  try { const s = row ? JSON.parse(row.data) : {}, v = s.tickers?.login === false ? "" : s.loginNotice; notice = typeof v === "string" ? v.slice(0, 2000) : ""; } catch { /* 무시 */ }
  return c.json({ notice, staff: !!(await staffPassword(c.env.ras_db)) }, 200, { "cache-control": "no-store" });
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
  return c.json({ authenticated: true, name: session.name ?? "", role: session.sub === "guest" ? "guest" : "admin", exp: session.exp });
});
app.post("/api/auth/extend", (c) => extendSession(c));
app.get("/api/me/sign", (c) => mySign(c));
app.put("/api/me/sign", (c) => mySign(c));
app.post("/api/me/sign", (c) => mySign(c));
app.on(["GET", "PUT", "DELETE"], "/api/me/push", (c) => myPush(c));
app.put("/api/auth/staff", adminOnly, (c) => setStaffPassword(c));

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

/** 다른 쓰기와 부딪혔을 때 — 조금씩 다르게 쉬었다가 다시 해야 여럿이 또 한꺼번에 부딪히지 않는다 */
const TRIES = 15;
const pause = (attempt: number) => new Promise((r) => setTimeout(r, Math.random() * Math.min(400, 40 * (attempt + 1))));

/* ── 서명 받기 공용 ─────────────────────────────────────────
   서명 한 칸을 바꾸는 일은 '문서 읽기 → 칸 채우기 → 문서 쓰기'라, 여러 사람이 같은 때에 서명하면
   나중 쓰기가 앞사람 서명을 지웠다(2026-12-29). 읽은 내용 그대로일 때만 쓰고, 그새 바뀌었으면 다시 읽어 처음부터 한다(link.ts와 같은 방식) */
type Refuse = { error: string; status: 403 | 404 };
type SignPlace = { previous: string | undefined; apply: (signId: string | undefined, signedAt: number | undefined) => void };

/** 지금 서명하려는 사람 — 로그인한 이름은 세션에서만 읽는다(본문에 적어 보낸 이름은 믿지 않는다) */
async function loadSigner(c: Context<{ Bindings: Bindings; Variables: Variables }>): Promise<Signer> {
  const [session, row] = await Promise.all([
    readSession(c),
    c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>(),
  ]);
  return { me: session?.name ?? "", admin: c.get("role") === "admin", staff: withDefaults(row ? JSON.parse(row.data) : null).staff };
}

async function dropPhoto(env: Bindings, id: string) {
  await env.ras_photos.delete(id);
  await env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(id).run();
}

async function signDoc<T extends { updatedAt: number }>(
  c: Context<{ Bindings: Bindings; Variables: Variables }>,
  table: "trainings" | "job_assessments" | "routine_assessments",
  id: string,
  image: string | null,
  /** 서명이 들어갈 칸을 찾는다. 받을 수 없으면 까닭을 돌려준다 */
  place: (doc: T) => SignPlace | Refuse,
  /** 그 칸의 주인 — 본인만 서명하고, 지우기는 본인과 관리자만 한다(src/lib/signRule.ts) */
  owner: (doc: T) => SignOwner | null,
  /** 서명이 바뀐 뒤 할 일(자동 잠금) */
  after?: (doc: T) => void,
) {
  const who = await loadSigner(c);
  let signId: string | undefined;
  const refuse = async (error: string, status: 403 | 404 | 409) => {
    if (signId) await dropPhoto(c.env, signId);
    return c.json({ error }, status);
  };
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const row = await c.env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
    if (!row) return refuse("문서를 찾을 수 없습니다.", 404);
    const doc = JSON.parse(row.data) as T;
    const slot = place(doc);
    if ("error" in slot) return refuse(slot.error, slot.status);
    const mine = owner(doc);
    const why = mine ? (image ? signRefusal(mine, who) : clearRefusal(mine, who)) : "서명 칸을 찾을 수 없습니다.";
    if (why) return refuse(why, 403);
    if (image && !signId) {
      // 서명 그림은 사진과 같은 취급이다 — R2에 넣고 id만 문서에 남긴다. 사진 업로드 권한(/api/photos)에 기대지 않고
      // 여기서 직접 넣는다: 관리자가 그 권한을 꺼 두더라도 서명은 항상 받을 수 있어야 하기 때문이다
      const comma = image.indexOf(",");
      const contentType = image.slice(0, comma).match(/^data:([^;]+)/)?.[1] ?? "image/png";
      const binary = atob(image.slice(comma + 1));
      const bytes = new Uint8Array(binary.length);
      for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
      signId = crypto.randomUUID();
      await c.env.ras_photos.put(signId, bytes, { httpMetadata: { contentType } });
      // photo_meta에도 반드시 넣는다 — 초기화·고아 정리·용량 계산이 전부 이 표를 본다
      await c.env.ras_db
        .prepare("INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4)")
        .bind(signId, bytes.byteLength, contentType, Date.now())
        .run();
    }
    slot.apply(signId, signId ? Date.now() : undefined);
    after?.(doc);
    doc.updatedAt = Date.now();
    const res = await c.env.ras_db
      .prepare(`UPDATE ${table} SET data = ?2, updated_at = ?3 WHERE id = ?1 AND data = ?4`)
      .bind(id, JSON.stringify(doc), doc.updatedAt, row.data)
      .run();
    if (!res.meta.changes) {
      await pause(attempt);
      continue;
    }
    // 다시 서명하거나 지우면 옛 그림은 남겨 둘 이유가 없다 — 문서가 확실히 바뀐 뒤에만 지운다
    if (slot.previous) await dropPhoto(c.env, slot.previous);
    return c.json(doc);
  }
  return refuse("동시에 서명하는 사람이 많아 저장하지 못했습니다. 다시 저장해 주세요.", 409);
}

/** 문서 저장(PUT)에서 서명 칸은 **서버 것이 기준**이다 — 서명은 전용 경로로만 바뀌므로,
    열어 둔 지 오래된 화면에서 저장해도 그새 받은 서명·다시 받은 서명이 옛것으로 돌아가지 않는다.
    본문에 실려 온 새 서명은 받지 않고, 이름이 다른 사람으로 바뀌면 앞사람 서명을 떼어 낸다(대리 서명 방지, 2026-12-30) */
function keptSign(next: SignOwner, old: (SignOwner & { sign?: string; signedAt?: number }) | undefined, staff: string[]) {
  const keep = old && (nameKey(old.name) === nameKey(next.name) || (openSlot(old, staff) && openSlot(next, staff)));
  return { sign: keep ? old.sign : undefined, signedAt: keep ? old.signedAt : undefined };
}
function keepSigns<T extends { id: string; name: string; external?: boolean; sign?: string; signedAt?: number }>(incoming: unknown, stored: unknown, staff: string[], external?: boolean): T[] {
  const own = (p: T) => ({ ...p, external: external ?? !!p.external });
  const olds = new Map(((stored as T[] | undefined) ?? []).map((p) => [p.id, own(p)]));
  return ((incoming as T[] | undefined) ?? []).map((p) => ({ ...p, ...keptSign(own(p), olds.get(p.id), staff) }));
}

/** 서명이 있는 문서의 저장 — 저장된 서명을 새 본문에 얹고, 얹는 사이 또 서명이 들어왔으면 다시 읽어 처음부터 한다 */
async function putKeeping(
  env: Bindings,
  table: string,
  id: string,
  body: Record<string, unknown>,
  who: Signer,
  preserve: (incoming: Record<string, unknown>, stored: Record<string, unknown>, who: Signer) => Record<string, unknown>,
): Promise<{ doc: Record<string, unknown>; prev: string | null } | null> {
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const row = await env.ras_db.prepare(`SELECT data FROM ${table} WHERE id = ?1`).bind(id).first<{ data: string }>();
    const kept = preserve(body, row ? (JSON.parse(row.data) as Record<string, unknown>) : {}, who);
    const updatedAt = Date.now();
    const doc: Record<string, unknown> = { ...kept, id, updatedAt };
    const values = [id, JSON.stringify(doc), String(kept.facility ?? ""), String(kept.process ?? ""), updatedAt];
    const res = row
      ? await env.ras_db.prepare(`UPDATE ${table} SET data = ?2, facility = ?3, process = ?4, updated_at = ?5 WHERE id = ?1 AND data = ?6`).bind(...values, row.data).run()
      : await env.ras_db.prepare(`INSERT INTO ${table} (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(id) DO NOTHING`).bind(...values).run();
    if (res.meta.changes) return { doc, prev: row?.data ?? null };
    await pause(attempt);
  }
  return null;
}
/** putKeeping으로 저장하고 답한다 — 새로 서명할 사람이 생겼으면 바로 알린다(응답은 기다리게 하지 않는다) */
async function saveSigned(c: Context<{ Bindings: Bindings; Variables: Variables }>, table: string, id: string, body: Record<string, unknown>, preserve: Parameters<typeof putKeeping>[5]) {
  const who = await loadSigner(c);
  const saved = await putKeeping(c.env, table, id, body, who, preserve);
  if (!saved) return c.json({ error: "다른 사람이 서명하는 중이라 저장하지 못했습니다. 다시 저장해 주세요." }, 409);
  c.executionCtx.waitUntil(notifyNewSigners(c.env, table, saved.prev, saved.doc, who.me));
  return c.json(saved.doc);
}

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
  preserve?: (incoming: Record<string, unknown>, stored: Record<string, unknown>, who: Signer) => Record<string, unknown>,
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
    const body = await c.req.json<Record<string, unknown>>();
    if (preserve) return saveSigned(c, table, id, body, preserve);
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
    // 하트('저도 겪었어요') — 문서와 따로 둔다. 문서 안에 두면 제보를 고쳐 저장할 때 그 사이 눌린 하트가 지워진다
    c.env.ras_db.prepare("CREATE TABLE IF NOT EXISTS near_miss_hearts (doc_id TEXT NOT NULL, who TEXT NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY (doc_id, who))"),
  ]).catch((e) => { nearMissReady = null; throw e; });
  await nearMissReady;
  await next();
});
/** 하트를 누른 사람 — 로그인한 이름으로 센다. 이름 없이 들어온 접속(관리자 · 게스트)은 수만 본다 */
const heartWho = async (c: Context<{ Bindings: Bindings; Variables: Variables }>) => {
  const s = await readSession(c);
  return s?.name || "";
};
app.get("/api/nearmisses/hearts", async (c) => {
  const who = await heartWho(c);
  const { results } = await c.env.ras_db
    .prepare("SELECT doc_id AS id, COUNT(*) AS n, MAX(who = ?1) AS mine FROM near_miss_hearts WHERE doc_id IN (SELECT id FROM near_misses) GROUP BY doc_id")
    .bind(who)
    .all<{ id: string; n: number; mine: number }>();
  return c.json({ counts: Object.fromEntries(results.map((r) => [r.id, r.n])), mine: results.filter((r) => r.mine).map((r) => r.id), can: !!who }, 200, { "cache-control": "no-store" });
});
app.put("/api/nearmisses/:id/heart", async (c) => {
  const who = await heartWho(c), id = c.req.param("id"), db = c.env.ras_db;
  if (!who) return c.json({ error: "이름으로 로그인해야 누를 수 있습니다." }, 403);
  const { on } = await c.req.json<{ on?: unknown }>().catch(() => ({ on: undefined }));
  if (typeof on !== "boolean") return c.json({ error: "요청이 올바르지 않습니다." }, 400);
  if (!(await db.prepare("SELECT 1 FROM near_misses WHERE id = ?1").bind(id).first())) return c.json({ error: "삭제된 제보입니다." }, 404);
  const [, row] = await db.batch<{ n: number }>([
    on
      ? db.prepare("INSERT INTO near_miss_hearts (doc_id, who, created_at) VALUES (?1, ?2, ?3) ON CONFLICT(doc_id, who) DO NOTHING").bind(id, who, Date.now())
      : db.prepare("DELETE FROM near_miss_hearts WHERE doc_id = ?1 AND who = ?2").bind(id, who),
    db.prepare("SELECT COUNT(*) AS n FROM near_miss_hearts WHERE doc_id = ?1").bind(id),
  ]);
  return c.json({ on, count: row.results[0]?.n ?? 0 });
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
  const { attendeeId, image } = await c.req.json<{ attendeeId: string; image: string | null }>();
  return signDoc<Training>(c, "trainings", c.req.param("id"), image, (doc) => {
    // 잠긴 문서는 게스트가 서명도 못 한다(관리자는 계속 가능) — 다른 서식의 잠금과 같은 규칙
    if (doc.locked && c.get("role") === "guest") return { error: "잠긴 문서에는 서명할 수 없습니다.", status: 403 };
    const a = doc.attendees.find((x) => x.id === attendeeId);
    if (!a) return { error: "참석자를 찾을 수 없습니다. 문서를 먼저 저장해 주세요.", status: 404 };
    return { previous: a.sign, apply: (sign, signedAt) => Object.assign(a, { sign, signedAt }) };
  }, (doc) => trainingOwner(doc, attendeeId));
});

app.route(
  "/api/trainings",
  collection<Training>("trainings", undefined, undefined, (incoming, stored, who) => {
    // 관리자가 문서를 열어 둔 사이에 받은 서명을 저장 한 번으로 날리지 않게 지킨다.
    // 참석자를 명단에서 아예 빼면 그 사람은 incoming에 없으므로 정상적으로 사라진다.
    const attendees = keepSigns<TrainingAttendee>(incoming.attendees, stored.attendees, who.staff, true);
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
  // target: 참여자 id, 세부내역 담당자는 "row:행 id", 평가자·승인자는 "evaluator"/"approver"
  const { target, image } = await c.req.json<{ target: string; image: string | null }>();
  return signDoc<JobAssessment>(c, "job_assessments", c.req.param("id"), image, (doc) => {
    // 승인자 서명 전에 예전 기준으로 저절로 잠긴 문서는 풀어서 본다(2026-11-18)
    if (doc.autoLocked && !handSignaturesComplete(doc)) { doc.locked = false; doc.autoLocked = false; }
    if (doc.locked && c.get("role") === "guest") return { error: "잠긴 문서에는 서명할 수 없습니다.", status: 403 };
    // 평가자·승인자는 명단이 아니라 문서에 바로 붙은 칸 하나라 참여자와 다른 자리에 쓴다
    if (target === "evaluator") return { previous: doc.evaluatorSign, apply: (evaluatorSign, evaluatorSignedAt) => Object.assign(doc, { evaluatorSign, evaluatorSignedAt }) };
    if (target === "approver") return { previous: doc.approvedBySign, apply: (approvedBySign, approvedBySignedAt) => Object.assign(doc, { approvedBySign, approvedBySignedAt }) };
    if (target.startsWith("row:")) {
      // 담당자는 참여자 명단이 아니라 세부내역 행마다 이름 칸 하나라 행 id로 가리킨다
      const r = doc.rows.find((x) => x.id === target.slice(4));
      if (!r) return { error: "세부내역 행을 찾을 수 없습니다.", status: 404 };
      return { previous: r.ownerSign, apply: (ownerSign, ownerSignedAt) => Object.assign(r, { ownerSign, ownerSignedAt }) };
    }
    const p = doc.participants.find((x) => x.id === target);
    if (!p) return { error: "참여자를 찾을 수 없습니다. 문서를 먼저 저장해 주세요.", status: 404 };
    return { previous: p.sign, apply: (sign, signedAt) => Object.assign(p, { sign, signedAt }) };
  }, (doc) => jobOwner(doc, target), (doc) => { cleanNoSign(doc); applyAutoLock(doc, handSignaturesComplete(doc)); });
});

/** 서명을 받을 수 없는 칸에 사유를 남기거나(reason) 되돌린다(reason: null) — 관리자만. 평가자·승인자는 칸 목록에 없어 거절된다 */
app.post("/api/jobassessments/:id/no-sign", async (c) => {
  if (c.get("role") !== "admin") return c.json({ error: "관리자만 정리할 수 있습니다." }, 403);
  const body = (await c.req.json().catch(() => null)) as { targets?: unknown; reason?: unknown } | null;
  const targets = Array.isArray(body?.targets) ? body.targets.filter((t): t is string => typeof t === "string") : [];
  const reason = typeof body?.reason === "string" ? body.reason.replace(/\s+/g, " ").trim() : null;
  if (!targets.length || (body?.reason !== null && !reason)) return c.json({ error: "정리할 사람과 사유를 골라 주세요." }, 422);
  if (reason && reason.length > NO_SIGN_MAX) return c.json({ error: `사유는 ${NO_SIGN_MAX}자까지 적을 수 있습니다.` }, 422);
  const by = (await loadSigner(c)).me || "관리자", id = c.req.param("id");
  for (let attempt = 0; attempt < TRIES; attempt += 1) {
    const row = await c.env.ras_db.prepare("SELECT data FROM job_assessments WHERE id = ?1").bind(id).first<{ data: string }>();
    if (!row) return c.json({ error: "문서를 찾을 수 없습니다." }, 404);
    const doc = JSON.parse(row.data) as JobAssessment;
    // 그새 본인이 서명한 칸은 건드리지 않는다
    const slots = noSignSlots(doc).filter((s) => targets.includes(s.target) && !s.signed);
    if (!slots.length) return c.json({ error: "정리할 수 있는 칸이 없습니다. 화면을 새로고침해 주세요." }, 409);
    const noSign = { ...doc.noSign };
    for (const s of slots) {
      if (reason) noSign[s.target] = { name: s.name, reason, by, at: Date.now() };
      else delete noSign[s.target];
    }
    doc.noSign = noSign;
    cleanNoSign(doc);
    if (doc.autoLocked && !handSignaturesComplete(doc)) Object.assign(doc, { locked: false, autoLocked: false });
    doc.updatedAt = Date.now();
    const res = await c.env.ras_db.prepare("UPDATE job_assessments SET data = ?2, updated_at = ?3 WHERE id = ?1 AND data = ?4").bind(id, JSON.stringify(doc), doc.updatedAt, row.data).run();
    if (res.meta.changes) return c.json(doc);
    await pause(attempt);
  }
  return c.json({ error: "동시에 저장하는 사람이 많아 저장하지 못했습니다. 다시 시도해 주세요." }, 409);
});

app.route(
  "/api/jobassessments",
  // 작업평가는 게스트가 직접 등록·수정하는 문서라 전용 권한(jobAssessment)으로 연다 —
  // 설문지·작업중지권과 같은 방식이다(관리자의 일반 edit/delete와 분리)
  collection<JobAssessment>("job_assessments", { write: ["jobAssessment"], remove: ["jobAssessment"] }, undefined, (incoming, stored, who) => {
    // 관리자가 문서를 열어 둔 사이에 받은 서명을 저장 한 번으로 날리지 않게 지킨다
    const old = stored as unknown as JobAssessment;
    const participants = keepSigns<JobParticipant>(incoming.participants, old.participants, who.staff);
    // 담당자 서명(행마다)도 같은 이유로 지킨다
    const rowSigns = new Map((old.rows ?? []).map((r) => [r.id, r]));
    const rows = ((incoming.rows as JobAssessment["rows"] | undefined) ?? []).map((r) => {
      const kept = rowSigns.get(r.id);
      const { sign, signedAt } = keptSign({ name: r.owner, external: false }, kept && { name: kept.owner, external: false, sign: kept.ownerSign, signedAt: kept.ownerSignedAt }, who.staff);
      return { ...r, ownerSign: sign, ownerSignedAt: signedAt };
    });
    // 평가자·승인자 서명도 같은 이유로 지킨다
    const one = (now: unknown, was: string | undefined, sign?: string, signedAt?: number) =>
      keptSign({ name: String(now ?? ""), external: false }, { name: was ?? "", external: false, sign, signedAt }, who.staff);
    const ev = one(incoming.evaluator, old.evaluator, old.evaluatorSign, old.evaluatorSignedAt);
    const ap = one(incoming.approvedBy, old.approvedBy, old.approvedBySign, old.approvedBySignedAt);
    const next = {
      ...incoming, participants, rows,
      evaluatorSign: ev.sign, evaluatorSignedAt: ev.signedAt,
      approvedBySign: ap.sign, approvedBySignedAt: ap.signedAt,
      noSign: old.noSign, // 서명 없음 사유도 서버 것이 기준이다
    } as JobAssessment;
    cleanNoSign(next);
    if (next.autoLocked && !handSignaturesComplete(next)) Object.assign(next, { locked: false, autoLocked: false });
    return clearManualLock(next, stored as JobAssessment);
  }),
);

/** 서명이 달린 한 줄의 공통 모양 — TBM 참석자와 일일교육 참석자가 이만큼은 같다 */
type SignedRow = { id: string; name: string; external?: boolean; sign?: string; signedAt?: number };

/* ── 상시평가 (TBM · 일일교육) ────────────────────────────────
   TBM은 등록·수정·삭제·서명 전부 게스트에게 열려 있다(전용 권한 routine, 기본
   켜짐). 일일교육은 등록·수정·삭제만 별도 권한(education, 기본 꺼짐 — 관리자
   전용)으로 가르고, 서명은 그대로 routine을 쓴다 — 참석자가 직접 서명하는
   것까지 막을 이유는 없어서다(routineAssessmentsRouter가 등록·수정·삭제를 맡는다).
   서명은 본문을 덮어쓰는 PUT이 아니라 전용 경로로 받는다. target은 참석자 id,
   또는 TBM 리더를 가리키는 "leader". */
app.post("/api/routineassessments/:id/sign", requirePermission("routine"), async (c) => {
  const { target, image } = await c.req.json<{ target: string; image: string | null }>();
  return signDoc<RoutineDoc>(c, "routine_assessments", c.req.param("id"), image, (doc) => {
    if (doc.locked && c.get("role") === "guest") return { error: "잠긴 문서에는 서명할 수 없습니다.", status: 403 };
    if (!isEducation(doc) && target === "leader")
      return { previous: doc.leaderSign, apply: (leaderSign, leaderSignedAt) => Object.assign(doc, { leaderSign, leaderSignedAt }) };
    // 일일교육은 서명칸이 참석자 명단뿐이다(리더 같은 별도 칸이 없다)
    const people: SignedRow[] = isEducation(doc) ? doc.attendees : doc.participants;
    const p = people.find((x) => x.id === target);
    if (!p) return { error: "참석자를 찾을 수 없습니다. 문서를 먼저 저장해 주세요.", status: 404 };
    return { previous: p.sign, apply: (sign, signedAt) => Object.assign(p, { sign, signedAt }) };
  }, (doc) => routineOwner(doc, target), (doc) => applyAutoLock(doc, routineFullySigned(doc)));
});

/**
 * 상시평가 전용 라우터 — TBM과 일일교육이 **등록·수정·삭제 권한을 따로** 쓴다
 * (일일교육은 관리자 전용이 기본값이다). 공용 collection()은 표 하나에 권한 하나만
 * 걸 수 있어서, 여기서는 문서(TBM은 body에서, 삭제는 저장된 데이터에서)의 kind를 보고
 * 그때그때 routine/education 중 맞는 권한을 검사한다. 서명(/sign 경로)은 관여하지
 * 않는다 — 참석자가 직접 서명하는 것은 그대로 routine 권한(기본 켜짐)을 쓴다.
 */
function routineAssessmentsRouter(
  preserve: (incoming: Record<string, unknown>, stored: Record<string, unknown>, who: Signer) => Record<string, unknown>,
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
    const body = await c.req.json<Record<string, unknown>>();
    const denied = await checkWrite(c, body.kind);
    if (denied) return denied;
    if (await lockedForGuest(c, id)) return c.json({ error: "잠긴 문서는 수정할 수 없습니다." }, 403);
    return saveSigned(c, table, id, body, preserve);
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
  routineAssessmentsRouter((incoming, stored, who) => {
    /* 관리자가 문서를 열어 둔 사이에 받은 서명을 저장 한 번으로 날리지 않게 지킨다.
       서명이 담긴 자리가 종류마다 다르다 — TBM은 participants(+리더), 일일교육은 attendees. */
    const key = incoming.kind === "education" ? "attendees" : "participants";
    const next = { ...incoming, [key]: keepSigns<SignedRow>(incoming[key], stored[key], who.staff) } as RoutineDoc;
    // 리더 서명은 작성 화면에서도 받으므로(문서 저장에 실려 온다) 새로 받은 쪽을 쓴다.
    // 리더가 바뀌었거나 작성자가 서명을 보고 지운 것이면 되살리지 않는다
    const old = stored as unknown as Tbm;
    if (next.kind !== "education" && old.leaderSign && next.leaderName === old.leaderName) {
      const seen = Number(incoming.updatedAt ?? 0) >= (old.leaderSignedAt ?? 0); // 화면을 연 뒤에 들어온 서명인가
      if (next.leaderSign ? (next.leaderSignedAt ?? 0) < (old.leaderSignedAt ?? 0) : !seen) {
        next.leaderSign = old.leaderSign;
        next.leaderSignedAt = old.leaderSignedAt;
      }
    }
    if (next.kind !== "education" && next.leaderSign !== old.leaderSign) {
      // 새 서명은 리더 본인이 저장할 때만 받는다. 남이 지운 것이면 되살린다(리더를 바꾼 경우는 그대로 비운다)
      const same = nameKey(next.leaderName) === nameKey(old.leaderName);
      const slot = { name: next.leaderName, external: false };
      if (next.leaderSign ? signRefusal(slot, who) : same && clearRefusal(slot, who)) {
        next.leaderSign = same ? old.leaderSign : undefined;
        next.leaderSignedAt = same ? old.leaderSignedAt : undefined;
      }
    } else if (next.kind !== "education" && next.leaderSign && nameKey(next.leaderName) !== nameKey(old.leaderName)) {
      next.leaderSign = undefined;
      next.leaderSignedAt = undefined;
    }
    // 이름이 바뀌어 서명이 떨어진 문서는 저절로 걸렸던 잠금도 푼다
    if (next.autoLocked && !routineFullySigned(next)) Object.assign(next, { locked: false, autoLocked: false });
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

/** 바뀐 항목만 저장한다 — 여러 기기에서 서로 다른 항목을 고쳐도 덮어쓰지 않게 한 문장(json_set)으로 바꾼다 */
app.patch("/api/settings", adminOnly, async (c) => {
  const body = await c.req.json<Record<string, unknown>>().catch(() => null);
  const entries = body && typeof body === "object" && !Array.isArray(body) ? Object.entries(body).filter(([k]) => k !== "updatedAt") : [];
  if (!entries.length || entries.length > 40 || entries.some(([k, v]) => !/^[a-zA-Z]{1,40}$/.test(k) || v == null)) return c.json({ error: "설정 내용이 올바르지 않습니다." }, 400);
  const updatedAt = Date.now();
  const sets = entries.map(([k], i) => `, '$.${k}', json(?${i + 3})`).join("");
  const row = await c.env.ras_db
    .prepare(
      `INSERT INTO settings (id, data, updated_at) VALUES ('app', ?1, ?2)
       ON CONFLICT(id) DO UPDATE SET data = json_set(settings.data, '$.updatedAt', ?2${sets}), updated_at = ?2 RETURNING data`,
    )
    .bind(JSON.stringify({ ...Object.fromEntries(entries), updatedAt }), updatedAt, ...entries.map(([, v]) => JSON.stringify(v)))
    .first<{ data: string }>();
  return c.json(JSON.parse(row!.data));
});

/* ── 웹 푸시 구독 ───────────────────────────────────────────
   구독·해제는 관리자 전용이다(알림도 관리자만 받는다 — 게스트는 대상이 아니다). */
app.get("/api/push/vapid-key", adminOnly, async (c) => {
  if (!c.env.VAPID_PUBLIC_KEY) return c.json({ error: "푸시 키가 설정되지 않았습니다." }, 501);
  return c.json({ publicKey: c.env.VAPID_PUBLIC_KEY });
});

app.get("/api/push/subscribe", adminOnly, async (c) =>
  c.json({ on: !!(await c.env.ras_db.prepare("SELECT 1 FROM push_subscriptions WHERE endpoint = ?1").bind(c.req.query("endpoint") ?? "").first()) }));
/** 직원 서명 알림 — 켠 직원 보기, 지금 보내기 */
app.on(["GET", "POST"], "/api/push/staff", adminOnly, (c) => staffPush(c));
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
  // 문서가 아직 쓰는 사진은 지우지 않는다(2026-12-25) — 화면은 문서를 저장하기 전에 삭제부터 부르므로, 저장이 안 되면
  // 문서에 깨진 사진만 남았다(순회점검에서 실제로 겪음). 화면은 저장이 끝난 뒤 다시 지운다. 여러 문서가 같은 사진을 나눠 쓰는 경우도 막는다
  if (await photoInUse(c.env, id)) return c.json({ ok: true, kept: true });
  await c.env.ras_photos.delete(id);
  await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(id).run();
  return c.json({ ok: true });
});

/** 사용 중인(참조된) 사진 id 목록을 받아 그 외의 것을 정리한다 */
app.post("/api/photos/cleanup", adminOnly, async (c) => {
  const { used } = await c.req.json<{ used: string[] }>();
  const usedSet = new Set(used);
  // 하루가 안 된 사진은 남긴다 — 누군가 작성 중인(아직 저장 전인) 문서의 사진일 수 있다
  const { results } = await c.env.ras_db.prepare("SELECT id FROM photo_meta WHERE created_at < ?1").bind(Date.now() - 864e5).all<{ id: string }>();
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

/* ── 전체 백업 · 복원 ─────────────────────────────────────────
   문서 종류는 이 표 하나로 내려받기와 복원을 함께 한다 — 새 표를 만들면 여기 한 줄만 더한다.
   (따로 적어 두었더니 상시평가·인정심사가 양쪽에서 빠져 있었다, 2026-12-25)
   사진은 여기서 모으지 않는다: 수백 장을 한 요청에 담으면 끝나지 않는다. 앱(src/lib/db.ts exportBackup)이 나눠 받는다. */
type AnyDoc = { id: string } & Record<string, unknown>;
const BACKUP_TABLES: [key: string, table: string, facility: string, process: string][] = [
  ["assessments", "assessments", "facility", "process"],
  ["hazardInfos", "hazard_infos", "facility", "process"],
  ["inspections", "inspections", "facility", "process"],
  ["surveys", "surveys", "", "process"],
  ["stopWorks", "stop_works", "dept", "workName"],
  ["priorityActions", "priority_actions", "site", ""],
  ["trainings", "trainings", "kind", "place"],
  ["annualPlans", "annual_plans", "year", ""],
  ["jobAssessments", "job_assessments", "", "mainCategory"],
  ["routines", "routine_assessments", "facility", "process"],
  ["certReviews", "cert_reviews", "facility", "process"],
  ["nearMisses", "near_misses", "dept", "location"],
];
/** 원격 마이그레이션을 못 돌린 환경에서도 백업·복원이 되도록 아차사고 표는 없으면 만든다 */
const ensureNearMisses = (env: Bindings) =>
  env.ras_db.prepare("CREATE TABLE IF NOT EXISTS near_misses (id TEXT PRIMARY KEY, data TEXT NOT NULL, facility TEXT NOT NULL DEFAULT '', process TEXT NOT NULL DEFAULT '', updated_at INTEGER NOT NULL)").run();

/** 어느 문서든 이 사진(서명·첨부 포함) id를 적어 두고 있는가 */
async function photoInUse(env: Bindings, id: string): Promise<boolean> {
  await ensureNearMisses(env);
  const found = await env.ras_db.batch(
    BACKUP_TABLES.map(([, table]) => env.ras_db.prepare(`SELECT 1 FROM ${table} WHERE instr(data, ?1) > 0 LIMIT 1`).bind(id)),
  );
  return found.some((r) => r.results.length > 0);
}

app.get("/api/backup/docs", adminOnly, async (c) => {
  const db = c.env.ras_db;
  await ensureNearMisses(c.env);
  const [settings, ...tables] = await db.batch<{ data: string }>([
    db.prepare("SELECT data FROM settings WHERE id = 'app'"),
    ...BACKUP_TABLES.map(([, table]) => db.prepare(`SELECT data FROM ${table}`)),
  ]);
  return c.json({
    version: 5,
    ...Object.fromEntries(BACKUP_TABLES.map(([key], i) => [key, tables[i].results.map((r) => JSON.parse(r.data))])),
    settings: settings.results[0] ? JSON.parse(settings.results[0].data) : undefined,
  });
});
// 갱신 전 화면이 부르는 옛 주소 — 사진 없는 파일을 온전한 백업으로 착각하지 않게 막는다
app.get("/api/backup", adminOnly, (c) => c.json({ error: "화면을 새로고침한 뒤 다시 백업해 주세요." }, 410));

app.post("/api/backup/restore", adminOnly, async (c) => {
  const data = await c.req.json<Record<string, unknown> & { settings?: Record<string, unknown>; photos?: Record<string, string> }>();
  const db = c.env.ras_db;
  const now = Date.now();

  if ((data.nearMisses as AnyDoc[] | undefined)?.length) await ensureNearMisses(c.env);
  const writes = BACKUP_TABLES.flatMap(([key, table, facility, process]) =>
    ((data[key] as AnyDoc[] | undefined) ?? []).map((v) =>
      db
        .prepare(
          `INSERT INTO ${table} (id, data, facility, process, updated_at) VALUES (?1, ?2, ?3, ?4, ?5)
           ON CONFLICT(id) DO UPDATE SET data = ?2, facility = ?3, process = ?4, updated_at = ?5`,
        )
        .bind(v.id, JSON.stringify(v), String(v[facility] ?? ""), String(v[process] ?? ""), now),
    ),
  );
  for (let i = 0; i < writes.length; i += 50) await db.batch(writes.slice(i, i + 50));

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

  return c.json({ docs: writes.length });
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
  /** wrangler.toml의 [triggers] — 매일 08:00(KST)에는 관리자 요약, 10분마다 직원 서명 알림 */
  scheduled: async (event: ScheduledEvent, env: Bindings) => {
    if (event.cron === "*/10 * * * *") await runSignAlert(env, event.scheduledTime);
    else await runDailyDigest(env);
  },
};
