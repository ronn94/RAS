/**
 * 아이디·비밀번호 로그인 — SSM 대시보드와 같은 방식(HMAC 서명 세션 쿠키).
 * 계정을 여러 개 두지 않고, 안전팀이 공유하는 관리자 계정 하나를 Worker 시크릿으로 둔다.
 * 비밀번호 자체는 어디에도 저장하지 않고 매 요청마다 시간 상수 비교만 한다.
 *
 * 직원 로그인(2026-12-30, work-permit과 같은 방식) — 본인 이름 + 직원 공용 비밀번호. 권한은 게스트와 같다.
 * 비밀번호는 관리자가 설정 화면에서 정하고, 정하기 전에는 이름만으로 들어온다.
 */
import type { Context } from "hono";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

const b64 = (bytes: Uint8Array) =>
  btoa(String.fromCharCode(...bytes)).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
const fromB64 = (v: string) =>
  Uint8Array.from(atob(v.replaceAll("-", "+").replaceAll("_", "/") + "=".repeat((4 - (v.length % 4)) % 4)), (c) =>
    c.charCodeAt(0),
  );

/** 타이밍 공격 방지 — 길이가 같을 때 전 바이트를 항상 비교한다 */
function timingSafeEqual(a: Uint8Array, b: Uint8Array) {
  if (a.length !== b.length) return false;
  let out = 0;
  for (let i = 0; i < a.length; i++) out |= a[i] ^ b[i];
  return out === 0;
}

async function sign(value: string, secret: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
  ]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, encoder.encode(value)));
}

function readCookie(header: string | undefined | null, name: string): string | undefined {
  for (const part of (header ?? "").split(";")) {
    const i = part.indexOf("=");
    if (i < 0) continue;
    if (decodeURIComponent(part.slice(0, i).trim()) === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return undefined;
}

type SessionPayload = { sub: string; exp: number; /** 로그인할 때 적은 본인 이름 — '내 서명함'이 이 이름으로 찾는다 */ name?: string; /** 로그인할 때의 직원 비밀번호 판 — 비밀번호를 바꾸면 연장되지 않는다 */ v?: string };
type AuthEnv = { ADMIN_USERNAME?: string; ADMIN_PASSWORD?: string; SESSION_SECRET?: string; ras_db: D1Database };

// 로그인 유지 1시간(2026-11-11 지시, work-permit과 같게) — 화면의 [연장]으로 다시 1시간
const SESSION_HOURS = 1;
const COOKIE_NAME = "ras_session";

export async function readSession<Env extends { Bindings: AuthEnv }>(c: Context<Env>): Promise<SessionPayload | null> {
  const secret = c.env.SESSION_SECRET;
  const token = readCookie(c.req.header("cookie"), COOKIE_NAME);
  if (!token || !secret) return null;
  const [body, signature] = token.split(".");
  if (!body || !signature) return null;
  if (!timingSafeEqual(await sign(body, secret), fromB64(signature))) return null;
  try {
    const payload = JSON.parse(decoder.decode(fromB64(body))) as SessionPayload;
    if (payload.exp <= Date.now()) return null;
    // 관리자는 이름 없이 쓴다(2026-12-30) — 그 전에 이름을 적고 들어온 접속도 이름을 떼고 이어 간다
    if (payload.sub !== "guest") delete payload.name;
    return payload;
  } catch {
    return null;
  }
}

type LoginBody = { username?: string; password?: string; name?: string };
/** 완성된 한글 2~20자 — work-permit과 같은 규칙 */
const NAME = /^[가-힣]{2,20}$/;
const cleanName = (v: unknown) => String(v ?? "").replace(/\s+/g, "");

/** 세션 쿠키 발급(지금부터 1시간) — 로그인·연장이 같이 쓴다 */
async function issue<Env extends { Bindings: AuthEnv }>(c: Context<Env>, who: Omit<SessionPayload, "exp">, secret: string): Promise<number> {
  const exp = Date.now() + SESSION_HOURS * 60 * 60 * 1000;
  const payloadB64 = b64(encoder.encode(JSON.stringify({ ...who, exp })));
  const token = `${payloadB64}.${b64(await sign(payloadB64, secret))}`;
  c.header("set-cookie", `${COOKIE_NAME}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`);
  return exp;
}

/* ── 직원 공용 비밀번호 — settings 표의 'staff' 줄에 따로 둔다.
   앱 설정('app')은 게스트에게도 그대로 내려가고 백업에도 담기므로 거기 넣지 않는다.
   원문은 저장하지 않고 세션 비밀키로 서명한 값만 남긴다. */
type StaffPassword = { salt: string; hash: string };
export async function staffPassword(db: D1Database): Promise<StaffPassword | null> {
  const row = await db.prepare("SELECT data FROM settings WHERE id = 'staff'").first<{ data: string }>();
  const v = row ? (JSON.parse(row.data) as Partial<StaffPassword>) : null;
  return v?.salt && v.hash ? { salt: v.salt, hash: v.hash } : null;
}
const versionOf = (p: StaffPassword) => p.salt.slice(0, 8);
const hashStaff = (salt: string, password: string, secret: string) => sign(`staff:${salt}:${password}`, secret);

/** 관리자만 부른다(라우터의 adminOnly) — password가 null이면 해제하고 이름만으로 들어온다 */
export async function setStaffPassword<Env extends { Bindings: AuthEnv }>(c: Context<Env>) {
  const secret = c.env.SESSION_SECRET;
  if (!secret) return c.json({ error: "서버 설정이 완료되지 않았습니다." }, 503);
  const body = await c.req.json<{ password?: string | null }>().catch(() => ({}) as { password?: string | null });
  if (body.password === null) {
    await c.env.ras_db.prepare("DELETE FROM settings WHERE id = 'staff'").run();
    return c.json({ ok: true, staff: false });
  }
  const password = String(body.password ?? "");
  if (password.length < 4 || password.length > 50) return c.json({ error: "비밀번호는 4자 이상으로 정해 주세요." }, 422);
  const salt = crypto.randomUUID();
  const data = JSON.stringify({ salt, hash: b64(await hashStaff(salt, password, secret)) });
  await c.env.ras_db
    .prepare("INSERT INTO settings (id, data, updated_at) VALUES ('staff', ?1, ?2) ON CONFLICT(id) DO UPDATE SET data = ?1, updated_at = ?2")
    .bind(data, Date.now())
    .run();
  return c.json({ ok: true, staff: true });
}

export async function loginStaff<Env extends { Bindings: AuthEnv }>(c: Context<Env>) {
  const secret = c.env.SESSION_SECRET;
  const saved = await staffPassword(c.env.ras_db);
  if (!secret) return c.json({ error: "서버 설정이 완료되지 않았습니다." }, 503);
  const body = await c.req.json<LoginBody>().catch(() => ({}) as LoginBody);
  const name = cleanName(body.name);
  if (!NAME.test(name)) return c.json({ error: "이름은 한글로만 입력해 주세요." }, 422);
  if (name === "관리자") return c.json({ error: "쓸 수 없는 이름입니다. 본인 이름을 입력해 주세요." }, 422);
  // 비밀번호를 정하기 전에는 이름만으로 들어온다(예전 게스트 접속과 같은 문턱)
  if (saved && !timingSafeEqual(await hashStaff(saved.salt, String(body.password ?? ""), secret), fromB64(saved.hash)))
    return c.json({ error: "비밀번호가 올바르지 않습니다." }, 401);
  await issue(c, { sub: "guest", name, ...(saved ? { v: versionOf(saved) } : {}) }, secret);
  return c.json({ ok: true, username: name });
}

/**
 * 내 정보의 전자서명(2026-12-30) — 이름별로 하나, settings 표의 'sign:이름' 줄에 둔다('app'이 아니라 백업·설정 조회에 안 실린다).
 * 비밀번호 없이 이름만으로 들어온 접속에는 열지 않는다 — 아무 이름이나 적고 남의 서명을 꺼내 쓰지 못하게.
 */
export async function mySign<Env extends { Bindings: AuthEnv }>(c: Context<Env>) {
  const who = await readSession(c);
  const allowed = !!who?.name && !!who.v;
  const db = c.env.ras_db, id = `sign:${who?.name}`;
  // 첫 로그인 서명 등록 창은 한 사람에게 한 번만 — 저장하거나 '나중에'를 누르면 이름으로 표시해 둔다(기기를 바꿔도 다시 묻지 않는다)
  const askedId = `signask:${who?.name}`;
  const asked = () => db.prepare("INSERT INTO settings (id, data, updated_at) VALUES (?1, '{}', ?2) ON CONFLICT(id) DO NOTHING").bind(askedId, Date.now()).run();
  if (c.req.method === "GET") {
    const row = allowed ? await db.prepare("SELECT data FROM settings WHERE id = ?1").bind(id).first<{ data: string }>() : null;
    const ask = allowed && !row && !(await db.prepare("SELECT 1 FROM settings WHERE id = ?1").bind(askedId).first());
    return c.json({ allowed, ask, sign: row ? (JSON.parse(row.data) as { sign: string }).sign : "" }, 200, { "cache-control": "no-store" });
  }
  if (!allowed) return c.json({ error: "직원 비밀번호로 로그인해야 서명을 저장할 수 있습니다." }, 403);
  if (c.req.method === "POST") { await asked(); return c.json({ ok: true }); } // '나중에'
  const { sign } = await c.req.json<{ sign?: unknown }>().catch(() => ({ sign: undefined }));
  if (sign === "") {
    await db.prepare("DELETE FROM settings WHERE id = ?1").bind(id).run();
    await asked();
    return c.json({ ok: true });
  }
  if (typeof sign !== "string" || sign.length > 400_000 || !/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(sign)) return c.json({ error: "서명 이미지가 올바르지 않습니다." }, 422);
  await db
    .prepare("INSERT INTO settings (id, data, updated_at) VALUES (?1, ?2, ?3) ON CONFLICT(id) DO UPDATE SET data = ?2, updated_at = ?3")
    .bind(id, JSON.stringify({ sign }), Date.now())
    .run();
  await asked();
  return c.json({ ok: true });
}

export async function login<Env extends { Bindings: AuthEnv }>(c: Context<Env>) {
  const { ADMIN_USERNAME, ADMIN_PASSWORD, SESSION_SECRET } = c.env;
  if (!ADMIN_PASSWORD || !SESSION_SECRET) {
    return c.json({ error: "관리자 계정이 아직 설정되지 않았습니다." }, 503);
  }
  const body = await c.req.json<LoginBody>().catch(() => ({}) as LoginBody);
  const username = String(body.username ?? "");
  const password = String(body.password ?? "");
  const expectedUser = ADMIN_USERNAME || "admin";

  if (username !== expectedUser || !timingSafeEqual(encoder.encode(password), encoder.encode(ADMIN_PASSWORD))) {
    return c.json({ error: "아이디 또는 비밀번호가 올바르지 않습니다." }, 401);
  }

  await issue(c, { sub: username }, SESSION_SECRET);
  return c.json({ ok: true, username });
}

export async function loginGuest<Env extends { Bindings: AuthEnv }>(c: Context<Env>) {
  const secret = c.env.SESSION_SECRET;
  if (!secret) return c.json({ error: "서버 설정이 완료되지 않았습니다." }, 503);
  if (await staffPassword(c.env.ras_db)) return c.json({ error: "이름과 비밀번호로 로그인해 주세요. 화면을 새로고침하면 로그인 칸이 나옵니다." }, 403);
  await issue(c, { sub: "guest" }, secret);
  return c.json({ ok: true, username: "guest" });
}

export function logout(c: Context) {
  c.header("set-cookie", `${COOKIE_NAME}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`);
  return c.json({ ok: true });
}

/** 로그인 연장 — 유효한 세션일 때만, 지금부터 다시 1시간 */
export async function extendSession<Env extends { Bindings: AuthEnv }>(c: Context<Env>) {
  const secret = c.env.SESSION_SECRET;
  const session = await readSession(c);
  if (!session || !secret) return c.json({ error: "로그인이 만료되었습니다. 다시 로그인해 주세요." }, 401);
  // 직원 비밀번호를 정하거나 바꾼 뒤에는 예전 접속(이름 없는 게스트 포함)을 이어 가지 않는다
  const staff = session.sub === "guest" ? await staffPassword(c.env.ras_db) : null;
  if (staff && session.v !== versionOf(staff))
    return c.json({ error: "직원 비밀번호가 바뀌었습니다. 이름과 비밀번호로 다시 로그인해 주세요." }, 403);
  const { exp: _old, ...who } = session;
  const exp = await issue(c, who, secret);
  return c.json({ ok: true, exp });
}
