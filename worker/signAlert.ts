/**
 * 직원 서명 알림(2026-12-31) — 관리자 알림(push_subscriptions)과 받는 사람이 달라 표를 따로 둔다.
 * 한 기기는 마지막으로 켠 직원 한 사람의 것이다. 10분마다 Cron이 불러, 보낼 차례일 때만 문서를 읽는다.
 */
import { buildPushPayload } from "@block65/webcrypto-web-push";
import type { Context } from "hono";
import type { JobAssessment } from "../src/lib/jobAssessment";
import { findMySigns } from "../src/lib/mySigns";
import { nameKey } from "../src/lib/signRule";
import { withRoutineDefaults, type RoutineDoc } from "../src/lib/routine";
import { cleanSignAlert, cleanSignText, dueSlot, fillSignText, instantText, spanFrom, staffWhen, type SignAlert, type SignKind } from "../src/lib/signAlert";
import type { Training } from "../src/lib/types";
import { readSession } from "./auth";
import type { Bindings } from "./bindings";

type Sub = { endpoint: string; name: string; p256dh: string; auth: string };
/** 한 번에 보내는 기기 수 — 남은 기기는 다음 10분에 이어서 보낸다(한 번 실행에 쓸 수 있는 외부 요청 수가 정해져 있다) */
const BATCH = 35;
const RESUME_MS = 55 * 60e3;

let ready: Promise<unknown> | null = null;
const ensure = (db: D1Database) =>
  (ready ??= db.prepare("CREATE TABLE IF NOT EXISTS staff_push (endpoint TEXT PRIMARY KEY, name TEXT NOT NULL, p256dh TEXT NOT NULL, auth TEXT NOT NULL, last_slot TEXT NOT NULL DEFAULT '', created_at INTEGER NOT NULL)").run().catch((e) => { ready = null; throw e; }));

async function send(env: Bindings, s: Sub, m: { title: string; body: string }, tag = "ras-sign"): Promise<boolean> {
  try {
    const res = await fetch(s.endpoint, await buildPushPayload(
      { data: { ...m, view: "mysigns", id: null, tag }, options: { ttl: 6 * 3600, topic: tag, urgency: "high" } },
      { endpoint: s.endpoint, expirationTime: null, keys: { p256dh: s.p256dh, auth: s.auth } },
      { subject: env.VAPID_SUBJECT!, publicKey: env.VAPID_PUBLIC_KEY!, privateKey: env.VAPID_PRIVATE_KEY! },
    ));
    if (res.status === 404 || res.status === 410) await env.ras_db.prepare("DELETE FROM staff_push WHERE endpoint = ?1").bind(s.endpoint).run(); // 앱을 지웠거나 알림을 막은 기기
    return res.ok;
  } catch {
    return false; // 기기 하나가 실패해도 나머지는 보낸다
  }
}
const hasKeys = (env: Bindings) => !!(env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY && env.VAPID_SUBJECT);

type Docs = { jobs: JobAssessment[]; routines: RoutineDoc[]; trainings: Training[] };
/** 관리자가 고른 문서 종류·기간만 남긴다 */
function pick(cfg: SignAlert, at: number, d: Docs): Docs {
  const from = spanFrom(cfg.span, at), ok = (k: SignKind, date: string) => cfg.kinds[k] && (!from || (date || "") >= from);
  return { jobs: d.jobs.filter((v) => ok("job", v.date)), routines: d.routines.map(withRoutineDefaults).filter((v) => ok(v.kind, v.date)), trainings: d.trainings.filter((v) => ok("training", v.date)) };
}

/**
 * 즉시 알림(2026-12-31) — 새 문서에 이름이 들어갔거나, 있던 문서에 새로 추가된 사람에게만 보낸다.
 * 이미 적혀 있던 사람에게는 문서를 고쳐 저장해도 다시 보내지 않는다. 저장한 본인에게도 보내지 않는다.
 */
export async function notifyNewSigners(env: Bindings, table: string, prev: string | null, doc: Record<string, unknown>, actor: string) {
  try {
    const app = await env.ras_db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
    const cfg = cleanSignAlert(app ? JSON.parse(app.data).signAlert : null);
    if (!cfg.on || !cfg.instant || !hasKeys(env)) return;
    const wrap = (v: unknown): Docs => ({ jobs: table === "job_assessments" ? [v as JobAssessment] : [], routines: table === "routine_assessments" ? [v as RoutineDoc] : [], trainings: table === "trainings" ? [v as Training] : [] });
    const now = pick(cfg, Date.now(), wrap(doc));
    if (!now.jobs.length && !now.routines.length && !now.trainings.length) return;
    // 예전 문서에서는 서명 여부를 지우고 본다 — 이름이 적혀 있었는지만 필요하다
    const before = prev ? wrap(JSON.parse(prev, (k, v) => (/sign$/i.test(k) && typeof v === "string" ? "" : v))) : null;
    await ensure(env.ras_db);
    const subs = (await env.ras_db.prepare("SELECT endpoint, name, p256dh, auth FROM staff_push ORDER BY created_at").all<Sub>()).results;
    await Promise.all(subs
      .filter((s) => nameKey(s.name) !== nameKey(actor))
      .flatMap((s) => { const x = findMySigns(s.name, now, true)[0]; return x && !(before && findMySigns(s.name, before, false).length) ? [{ s, x }] : []; })
      .slice(0, BATCH)
      .map(({ s, x }) => send(env, s, instantText(s.name, x.kind, x.title), `ras-${x.id.replace(/[^\w-]/g, "").slice(-26)}`)));
  } catch (e) {
    console.error("즉시 서명 알림 실패", e); // 알림이 실패해도 저장은 그대로다
  }
}

/** now: 관리자가 '지금 보내기'를 눌렀을 때 — 요일·시각을 보지 않는다 */
export async function runSignAlert(env: Bindings, at: number, now = false): Promise<{ sent: number; left: number }> {
  const none = { sent: 0, left: 0 }, db = env.ras_db;
  const { results } = await db.prepare("SELECT id, data FROM settings WHERE id IN ('app', 'sign_alert_run')").all<{ id: string; data: string }>();
  const get = (id: string) => { const r = results.find((x) => x.id === id); return r ? JSON.parse(r.data) : null; };
  const app = get("app"), cfg = cleanSignAlert(app?.signAlert), text = cleanSignText(app?.signAlertText), run = get("sign_alert_run") as { slot: string; at: number; left: number } | null;
  if (!cfg.on || !hasKeys(env)) return none;
  const due = now ? `now ${at}` : dueSlot(cfg, at);
  // 차례가 아니어도, 앞서 보내다 남은 기기가 있으면 이어서 보낸다
  const slot = due || (run && run.left > 0 && at - run.at < RESUME_MS ? run.slot : "");
  if (!slot) return none;

  await ensure(db);
  const subs = (await db.prepare("SELECT endpoint, name, p256dh, auth FROM staff_push WHERE last_slot <> ?1 ORDER BY created_at LIMIT ?2").bind(slot, BATCH + 1).all<Sub>()).results;
  const batch = subs.slice(0, BATCH), left = subs.length - batch.length;
  let sent = 0;
  if (batch.length) {
    const load = async <T,>(table: string) => (await db.prepare(`SELECT data FROM ${table}`).all<{ data: string }>()).results.map((r) => JSON.parse(r.data) as T);
    const [jobs, routines, trainings] = await Promise.all([
      cfg.kinds.job ? load<JobAssessment>("job_assessments") : [],
      cfg.kinds.tbm || cfg.kinds.education ? load<RoutineDoc>("routine_assessments") : [],
      cfg.kinds.training ? load<Training>("trainings") : [],
    ]);
    const docs = pick(cfg, at, { jobs, routines, trainings });
    const counts = new Map([...new Set(batch.map((s) => s.name))].map((n) => [n, findMySigns(n, docs, true).length]));
    const done = await Promise.all(batch.map((s) => { const n = counts.get(s.name)!; return n ? send(env, s, { title: fillSignText(text.title, s.name, n), body: fillSignText(text.body, s.name, n) }) : false; }));
    sent = done.filter(Boolean).length;
    await db.prepare("UPDATE staff_push SET last_slot = ?1 WHERE endpoint IN (SELECT value FROM json_each(?2))").bind(slot, JSON.stringify(batch.map((s) => s.endpoint))).run();
  }
  await db.prepare("INSERT INTO settings (id, data, updated_at) VALUES ('sign_alert_run', ?1, ?2) ON CONFLICT(id) DO UPDATE SET data = ?1, updated_at = ?2")
    .bind(JSON.stringify({ slot, at: due ? at : run!.at, left }), at).run();
  return { sent, left };
}

type C = Context<{ Bindings: Bindings; Variables: { role: "admin" | "guest" } }>;
/** 내 기기 알림 켜기·끄기 — 직원 비밀번호로 들어온 접속만(이름만 적고 남의 알림을 받지 못하게) */
export async function myPush(c: C) {
  const who = await readSession(c), db = c.env.ras_db;
  const allowed = !!who?.name && !!who.v && hasKeys(c.env);
  if (c.req.method === "GET") {
    if (!allowed) return c.json({ on: false, mine: false, when: "", publicKey: "" });
    const app = await db.prepare("SELECT data FROM settings WHERE id = 'app'").first<{ data: string }>();
    const cfg = cleanSignAlert(app ? JSON.parse(app.data).signAlert : null);
    const endpoint = c.req.query("endpoint");
    if (endpoint) await ensure(db);
    const mine = !!endpoint && !!(await db.prepare("SELECT 1 FROM staff_push WHERE endpoint = ?1 AND name = ?2").bind(endpoint, who!.name!).first());
    return c.json({ on: cfg.on, mine, when: staffWhen(cfg), publicKey: c.env.VAPID_PUBLIC_KEY }, 200, { "cache-control": "no-store" });
  }
  if (!allowed) return c.json({ error: "직원 비밀번호로 로그인해야 알림을 받을 수 있습니다." }, 403);
  const b = await c.req.json<{ endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown } }>().catch(() => ({}) as { endpoint?: unknown; keys?: undefined });
  const endpoint = String(b.endpoint ?? ""), key = String(b.keys?.p256dh ?? ""), auth = String(b.keys?.auth ?? "");
  await ensure(db);
  if (c.req.method === "DELETE") {
    await db.prepare("DELETE FROM staff_push WHERE endpoint = ?1 AND name = ?2").bind(endpoint, who!.name!).run();
    return c.json({ ok: true });
  }
  if (!/^https:\/\/\S{10,1000}$/.test(endpoint) || !/^[\w-]{80,100}=*$/.test(key) || !/^[\w-]{16,40}=*$/.test(auth)) return c.json({ error: "알림 정보가 올바르지 않습니다." }, 400);
  await db.prepare("INSERT INTO staff_push (endpoint, name, p256dh, auth, created_at) VALUES (?1, ?2, ?3, ?4, ?5) ON CONFLICT(endpoint) DO UPDATE SET name = ?2, p256dh = ?3, auth = ?4")
    .bind(endpoint, who!.name!, key, auth, Date.now()).run();
  // 바로 하나 보내 실제로 오는지 본인이 확인하게 한다
  c.executionCtx.waitUntil(send(c.env, { endpoint, name: who!.name!, p256dh: key, auth }, { title: "서명 알림을 켰습니다", body: "서명할 문서가 남아 있으면 이렇게 알려 드립니다." }));
  return c.json({ ok: true });
}
/** 관리자 — 알림을 켠 직원 보기(GET), 지금 보내기(POST) */
export async function staffPush(c: C) {
  if (c.req.method === "POST") return c.json(await runSignAlert(c.env, Date.now(), true));
  await ensure(c.env.ras_db);
  const { results } = await c.env.ras_db.prepare("SELECT DISTINCT name FROM staff_push ORDER BY name").all<{ name: string }>();
  return c.json({ names: results.map((r) => r.name) });
}
