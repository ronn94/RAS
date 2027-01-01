/**
 * BP 안전포털 연계(2026-11-15) — work-permit 연계(worker/link.js)와 같은 방식.
 *  /api/link/*  : BP 서버만 부른다(머리글 x-link-key = LINK_SECRET, Cloudflare 비밀값)
 *    GET  /api/link/jobs?q=&from=&to=   등록 후보(평가자 서명까지 끝난 작업평가)
 *    GET  /api/link/jobs/:id            요약 + 문서 버전 + 보기 주소(짧은 보기 토큰)
 *    POST /api/link/jobs/:id/sign       {name, sign, version?, target?} 외부 참여자 서명
 *  /api/view/*  : 보기 토큰(작업평가 1건·읽기 전용·2시간)으로 여는 화면용
 *    GET  /api/view/job?vt=             문서 + 설정
 *    GET  /api/view/photo/:id?vt=       그 문서의 서명 그림만
 */
import type { Context } from "hono";
import { DEFAULT_SETTINGS, withDefaults } from "../src/lib/settings";
import { cleanNoSign } from "../src/lib/noSign";
import { handSignaturesComplete, type JobAssessment, type JobParticipant } from "../src/lib/jobAssessment";
import type { Bindings } from "./bindings";

type C = Context<{ Bindings: Bindings & { LINK_SECRET?: string } }>;
const enc = new TextEncoder();
const b64 = (u: Uint8Array) => btoa(String.fromCharCode(...u)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
async function hmac(v: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return b64(new Uint8Array(await crypto.subtle.sign("HMAC", key, enc.encode(v))));
}
const same = (a: string, b: string) => {
  const x = enc.encode(a), y = enc.encode(b);
  if (x.length !== y.length) return false;
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x[i] ^ y[i];
  return d === 0;
};
const VIEW_HOURS = 2;
async function viewToken(id: string, secret: string) {
  const exp = Date.now() + VIEW_HOURS * 3600e3;
  return `${id}.${exp}.${await hmac(`view:job:${id}:${exp}`, secret)}`;
}
async function verifyView(vt: string | null | undefined, secret?: string) {
  const [id, exp, sig] = String(vt ?? "").split(".");
  if (!id || !exp || !sig || !secret || Number(exp) < Date.now()) return null;
  return same(sig, await hmac(`view:job:${id}:${exp}`, secret)) ? id : null;
}
// 서명·사람 수를 뺀 내용으로 만든 버전 — 내용이 바뀌면 달라진다(서명 뒤 내용 변경 확인용)
async function version(doc: JobAssessment) {
  const strip = { ...doc, participants: [], rows: doc.rows.map((r) => ({ ...r, ownerSign: undefined, ownerSignedAt: undefined })), evaluatorSign: undefined, evaluatorSignedAt: undefined, approvedBySign: undefined, approvedBySignedAt: undefined, noSign: undefined, locked: undefined, autoLocked: undefined, updatedAt: undefined };
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(JSON.stringify(strip))));
  return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
/** PDF 저장본 판별용(2026-11-30) — 서명까지 포함한 문서 전체. version은 서명 충돌 확인용이라 서명을 빼서,
    BP가 그걸로 PDF를 캐시하면 나중에 들어온 승인자 서명이 PDF에 반영되지 않았다 */
async function renderVersion(doc: JobAssessment) {
  const h = new Uint8Array(await crypto.subtle.digest("SHA-256", enc.encode(JSON.stringify({ ...doc, updatedAt: undefined }))));
  return [...h.slice(0, 8)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
const loadJob = async (c: C, id: string) => {
  const row = await c.env.ras_db.prepare("SELECT data FROM job_assessments WHERE id = ?1").bind(id).first<{ data: string }>();
  return row ? (JSON.parse(row.data) as JobAssessment) : null;
};
const title = (d: JobAssessment) => d.content || [d.mainCategory, d.subCategory, d.detailCategory].filter(Boolean).join(" · ") || "(작업내용 없음)";
const summary = async (d: JobAssessment) => ({
  id: d.id, title: title(d), date: d.date, team: d.team, category: [d.mainCategory, d.subCategory, d.detailCategory].filter(Boolean).join(" · "),
  evaluator: d.evaluator, evaluated: !!d.evaluatorSign, approved: !!d.approvedBySign, locked: !!d.locked && !(d.autoLocked && !handSignaturesComplete(d)), version: await version(d), render_version: await renderVersion(d),
  external: d.participants.filter((p) => p.external).map((p) => ({ name: p.name, signed: !!p.sign })),
  // 지정된 내부 참여자(구성원) — BP 내 서명함에서 본인 칸에 서명할 수 있게(2026-11-30). 이름 있는 칸만
  internal: d.participants.filter((p) => !p.external && p.name.trim()).map((p) => ({ name: p.name.trim(), signed: !!p.sign })),
});

/** BP 내 서명함 '요약'(2027-01-01) — 서명 전에 읽어야 할 위험과 조치만 글로 보낸다. 사람 이름·서명은 넣지 않는다 */
const brief = (d: JobAssessment) => {
  const facts: [string, string][] = [["장소", [d.mainCategory, d.subCategory].filter(Boolean).join(" · ")], ["설비", d.detailCategory ?? ""], ["내용", d.content ?? ""]];
  const groups = d.rows.filter((r) => r.kind !== "finish").map((r, i) => ({
    title: r.stepName?.trim() || `${i + 1}단계`,
    items: [
      r.factor?.trim() ? `위험: ${r.factor.trim()}` : "",
      [...(r.ppes ?? []), r.ppeEtc ?? ""].filter((x) => x.trim()).length ? `보호구: ${[...(r.ppes ?? []), r.ppeEtc ?? ""].filter((x) => x.trim()).join(", ")}` : "",
      ...(r.actions ?? []), ...(r.customActions ?? []),
      r.measure?.trim() ? `감소대책: ${r.measure.trim()}` : "",
    ].map((x) => x.trim()).filter(Boolean),
  })).filter((g) => g.items.length);
  return { facts: facts.filter(([, v]) => v.trim()), groups };
};

export async function linkRoutes(c: C) {
  const secret = c.env.LINK_SECRET;
  if (!secret || !same(c.req.header("x-link-key") ?? "", secret)) return c.json({ error: "연계 인증 실패" }, 401);
  const parts = c.req.path.replace(/^\/api\/link\//, "").split("/");
  // BP에 연결된 작업평가 id 전체(2026-11-29) — 작업평가 목록의 'BP' 칩용. BP가 연결·해제 때마다 통째로 덮어쓴다
  if (parts[0] === "bp-links" && c.req.method === "POST") {
    const body = (await c.req.json().catch(() => null)) as { ids?: unknown } | null;
    const ids = Array.isArray(body?.ids) ? body!.ids.filter((x): x is string => typeof x === "string").slice(0, 5000) : [];
    await c.env.ras_db.prepare("INSERT INTO settings (id, data, updated_at) VALUES ('bp_links', ?1, ?2) ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at WHERE settings.data <> excluded.data") // 10분마다 같은 목록이 온다 — 달라졌을 때만 쓴다
      .bind(JSON.stringify(ids), Date.now()).run();
    return c.json({ ok: true, count: ids.length });
  }
  if (parts[0] !== "jobs") return c.json({ error: "없는 주소입니다." }, 404);
  const id = parts[1];
  if (!id && c.req.method === "GET") {
    const q = (c.req.query("q") ?? "").trim();
    // 작업평가는 작업 전에 미리 쓰는 경우가 많다 — 시작 30일 전부터 끝 7일 뒤까지, 검색어가 있으면 기간 무시
    const shift = (v: string | undefined, days: number, dflt: string) => { if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return dflt; const t = new Date(`${v}T00:00:00Z`); t.setUTCDate(t.getUTCDate() + days); return t.toISOString().slice(0, 10); };
    const from = q ? "0000-00-00" : shift(c.req.query("from"), -30, "0000-00-00"), to = q ? "9999-99-99" : shift(c.req.query("to") || c.req.query("from"), 7, "9999-99-99");
    const rows = (await c.env.ras_db.prepare("SELECT data FROM job_assessments ORDER BY updated_at DESC LIMIT 400").all<{ data: string }>()).results;
    const list = rows.map((r) => JSON.parse(r.data) as JobAssessment)
      .filter((d) => !d.date || (d.date >= from && d.date <= to))
      .filter((d) => !q || [d.content, d.mainCategory, d.subCategory, d.detailCategory, d.team, d.evaluator].some((x) => (x ?? "").includes(q)))
      .sort((a, b) => Number(!!b.evaluatorSign) - Number(!!a.evaluatorSign))
      .slice(0, 50);
    return c.json(await Promise.all(list.map(summary)));
  }
  const doc = id ? await loadJob(c, id) : null;
  if (!doc) return c.json({ error: "작업평가를 찾지 못했습니다." }, 404);
  if (!parts[2] && c.req.method === "GET") {
    return c.json({ ...(await summary(doc)), ...(c.req.query("brief") === "1" ? { brief: brief(doc) } : {}), view_path: `/view/job?vt=${encodeURIComponent(await viewToken(doc.id, secret))}` });
  }
  if (parts[2] === "sign" && c.req.method === "POST") {
    // 승인자 서명 전에 예전 기준으로 저절로 잠긴 문서는 풀어서 본다(2026-11-18 — 승인자까지 서명해야 잠금)
    if (doc.autoLocked && !handSignaturesComplete(doc)) { doc.locked = false; doc.autoLocked = false; }
    if (doc.locked) return c.json({ error: "잠긴(서명 완료된) 작업평가라 서명을 더 받을 수 없습니다." }, 409);
    const body = (await c.req.json().catch(() => ({}))) as { name?: string; sign?: string; version?: string; target?: string };
    const name = String(body.name ?? "").trim();
    const sign = String(body.sign ?? "");
    if (!/^[\p{L}\p{M}][\p{L}\p{M} .'-]{0,39}$/u.test(name)) return c.json({ error: "이름을 입력해 주세요(글자만, 40자 이내)." }, 422);
    if (!sign.startsWith("data:image/png;base64,") || sign.length > 400000) return c.json({ error: "서명 이미지가 올바르지 않습니다." }, 422);
    if (body.version && body.version !== (await version(doc))) return c.json({ error: "작업평가 내용이 바뀌었습니다. 다시 확인해 주세요." }, 409);
    const bin = atob(sign.slice(sign.indexOf(",") + 1));
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const signId = crypto.randomUUID();
    await c.env.ras_photos.put(signId, bytes, { httpMetadata: { contentType: "image/png" } });
    await c.env.ras_db.prepare("INSERT INTO photo_meta (id, size, content_type, created_at) VALUES (?1, ?2, ?3, ?4)").bind(signId, bytes.byteLength, "image/png", Date.now()).run();
    // 여러 사람이 동시에 서명해도 서로 덮어쓰지 않게(2026-11-18) — 읽은 내용 그대로일 때만 쓰고, 그새 바뀌었으면 다시 읽어 처음부터
    let raw = (await c.env.ras_db.prepare("SELECT data FROM job_assessments WHERE id = ?1").bind(doc.id).first<{ data: string }>())?.data ?? JSON.stringify(doc);
    for (let attempt = 0; attempt < 8; attempt++) {
      const d = JSON.parse(raw) as JobAssessment;
      if (d.autoLocked && !handSignaturesComplete(d)) { d.locked = false; d.autoLocked = false; }
      if (d.locked) return c.json({ error: "잠긴(서명 완료된) 작업평가라 서명을 더 받을 수 없습니다." }, 409);
      // 지정된 내부 참여자(구성원) 본인 칸이면 그 칸에 서명한다(2026-11-30, BP 내 서명함). 외부 명단에 같은 이름이 있으면 외부가 먼저
      const mine = d.participants.find((x) => !x.external && x.name.trim() === name);
      if (mine && !d.participants.some((x) => x.external && x.name.trim() === name)) {
        const previous = mine.sign;
        mine.sign = signId; mine.signedAt = Date.now();
        cleanNoSign(d);
        if (handSignaturesComplete(d)) { d.locked = true; d.autoLocked = true; }
        d.updatedAt = Date.now();
        const res = await c.env.ras_db.prepare("UPDATE job_assessments SET data = ?1, updated_at = ?2 WHERE id = ?3 AND data = ?4").bind(JSON.stringify(d), d.updatedAt, d.id, raw).run();
        if (res.meta.changes) {
          if (previous) { await c.env.ras_photos.delete(previous); await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(previous).run(); }
          return c.json({ ok: true, added: false });
        }
        const again = await c.env.ras_db.prepare("SELECT data FROM job_assessments WHERE id = ?1").bind(d.id).first<{ data: string }>();
        if (!again) return c.json({ error: "작업평가를 찾지 못했습니다." }, 404);
        raw = again.data;
        continue;
      }
      // 외부 참여자만 — 누른 칸(target) → 같은 이름 → 이름이 비어 있는 칸 → 새 줄 순서로 찾는다
      const ext = d.participants.filter((x) => x.external);
      let p: JobParticipant | undefined = body.target ? ext.find((x) => x.id === body.target) : undefined;
      if (p && p.name.trim() && p.name.trim() !== name) p = undefined;
      // 이미 다른 사람 서명이 들어간 칸은 건너뛴다(동시에 같은 칸을 누른 경우)
      if (p && p.sign && p.name.trim() !== name) p = undefined;
      p ??= ext.find((x) => x.name.trim() === name) ?? ext.find((x) => !x.name.trim() && !x.sign);
      let added = false;
      if (!p) { p = { id: crypto.randomUUID(), name, external: true }; d.participants.push(p); added = true; }
      if (!p.name.trim()) p.name = name;
      const previous = p.sign;
      p.sign = signId; p.signedAt = Date.now();
      // 서명이 다 모이면 저절로 잠근다(worker/index.ts applyAutoLock과 같은 규칙)
      cleanNoSign(d);
      if (handSignaturesComplete(d)) { d.locked = true; d.autoLocked = true; }
      d.updatedAt = Date.now();
      const res = await c.env.ras_db.prepare("UPDATE job_assessments SET data = ?2, updated_at = ?3 WHERE id = ?1 AND data = ?4").bind(d.id, JSON.stringify(d), d.updatedAt, raw).run();
      if (res.meta?.changes) {
        if (previous) { await c.env.ras_photos.delete(previous); await c.env.ras_db.prepare("DELETE FROM photo_meta WHERE id = ?1").bind(previous).run(); }
        return c.json({ ok: true, added });
      }
      const again = await c.env.ras_db.prepare("SELECT data FROM job_assessments WHERE id = ?1").bind(d.id).first<{ data: string }>();
      if (!again) return c.json({ error: "작업평가를 찾지 못했습니다." }, 404);
      raw = again.data;
    }
    return c.json({ error: "동시에 서명하는 사람이 많아 저장하지 못했습니다. 잠시 뒤 다시 제출해 주세요." }, 409);
  }
  return c.json({ error: "지원하지 않는 요청입니다." }, 405);
}

/** 서류 확인 QR(2026-12-12) — 인쇄물 오른쪽 위 QR에 넣는 주소용. work-permit 허가서와 같은 방식:
    문서 번호에 서명을 붙여 번호만 바꿔 다른 문서를 볼 수 없게 하고, 종이가 남아 있는 동안 찍히므로 만료는 없다 */
export async function checkToken(id: string, secret: string) {
  return `${id}.${(await hmac(`check:job:${id}`, secret)).slice(0, 22)}`;
}
async function verifyCheck(t: string | null | undefined, secret?: string) {
  const s = String(t ?? ""); const i = s.lastIndexOf(".");
  const id = s.slice(0, i), sig = s.slice(i + 1);
  if (i < 1 || !sig || !secret) return null;
  return same(sig, (await hmac(`check:job:${id}`, secret)).slice(0, 22)) ? id : null;
}
/** GET /api/check?t= — 로그인 없이 최소 정보(작업명·날짜·부서·서명 상태)와 짧은 보기 주소만 준다(사람 이름·서명 그림 없음) */
export async function checkRoutes(c: C) {
  const secret = c.env.LINK_SECRET;
  const id = await verifyCheck(c.req.query("t"), secret);
  if (!id || !secret) return c.json({ error: "확인할 수 없는 QR코드입니다." }, 404);
  const doc = await loadJob(c, id);
  if (!doc) return c.json({ error: "삭제된 작업평가입니다." }, 404);
  return c.json({ id: doc.id, title: title(doc), date: doc.date, team: doc.team, evalType: doc.evalType, category: [doc.mainCategory, doc.subCategory, doc.detailCategory].filter(Boolean).join(" · "),
    evaluated: !!doc.evaluatorSign, approved: !!doc.approvedBySign, locked: !!doc.locked, view_path: `/view/job?vt=${encodeURIComponent(await viewToken(doc.id, secret))}` }, 200, { "cache-control": "no-store" });
}
/** 로그인한 화면에서 인쇄물 QR용 토큰을 받는다 */
export async function checkTokenFor(c: C, id: string) {
  const secret = c.env.LINK_SECRET;
  if (!secret) return c.json({ token: null });
  return c.json({ token: await checkToken(id, secret) });
}

export async function viewRoutes(c: C) {
  const id = await verifyView(c.req.query("vt") ?? c.req.header("x-view-token"), c.env.LINK_SECRET);
  if (!id) return c.json({ error: "보기 주소가 만료되었습니다. 다시 열어 주세요." }, 401);
  const doc = await loadJob(c, id);
  if (!doc) return c.json({ error: "작업평가를 찾지 못했습니다." }, 404);
  const path = c.req.path;
  if (path === "/api/view/job") {
    const row = await c.env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
    let settings;
    try { settings = withDefaults(row ? JSON.parse(row.data) : DEFAULT_SETTINGS); } catch { settings = withDefaults(DEFAULT_SETTINGS); }
    return c.json({ job: doc, settings, version: await version(doc), check_token: await checkToken(doc.id, c.env.LINK_SECRET!) });
  }
  const m = /^\/api\/view\/photo\/([\w-]+)$/.exec(path);
  if (m) {
    const ids = new Set([doc.evaluatorSign, doc.approvedBySign, ...doc.participants.map((p) => p.sign), ...doc.rows.map((r) => r.ownerSign)].filter(Boolean) as string[]);
    if (!ids.has(m[1])) return c.json({ error: "이 문서의 그림이 아닙니다." }, 403);
    const obj = await c.env.ras_photos.get(m[1]);
    if (!obj) return c.notFound();
    return new Response(obj.body, { headers: { "content-type": obj.httpMetadata?.contentType ?? "image/png", "cache-control": "private, max-age=3600" } });
  }
  return c.json({ error: "없는 주소입니다." }, 404);
}
