/**
 * 로그인 — 관리자(아이디·비밀번호) / 직원(이름·공용 비밀번호, 2026-12-30) / 직원 비밀번호를 정하기 전의 게스트.
 * Worker가 서명한 세션 쿠키(HttpOnly)로 인증 상태를 유지한다.
 * 게스트는 뷰어다 — 설정에서 켠 개별 권한(edit·delete·photo)만 쓸 수 있고
 * 관리 기능(설정 변경·백업·초기화)은 서버가 항상 막는다.
 */
export type Role = "admin" | "guest";

export type Identity = {
  /** 로그인할 때 적은 본인 이름 — 비어 있을 수 있다(이름 없는 게스트, 이름을 안 적은 관리자) */
  name: string;
  role: Role;
  authenticated: boolean;
  /** 로그인 만료 시각(ms) — 1시간. 화면 타이머가 쓴다 */
  exp?: number;
};

/** 로그인 여부만 조용히 확인한다(실패해도 예외를 던지지 않음) */
export async function checkAuth(): Promise<Identity> {
  try {
    const res = await fetch("/api/identity", { credentials: "same-origin" });
    if (!res.ok) return { name: "", role: "guest", authenticated: false };
    const data = (await res.json()) as { authenticated: boolean; name?: string; role?: Role; exp?: number };
    return { authenticated: data.authenticated, name: data.name ?? "", role: data.role ?? "guest", exp: data.exp };
  } catch {
    return { name: "", role: "guest", authenticated: false };
  }
}

async function postAuth(path: string, body?: unknown): Promise<{ ok: true } | { ok: false; message: string }> {
  try {
    const res = await fetch(path, {
      method: "POST",
      credentials: "same-origin",
      headers: { "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    if (!res.ok) return { ok: false, message: data.error || "로그인에 실패했습니다." };
    return { ok: true };
  } catch {
    return { ok: false, message: "서버에 연결하지 못했습니다. 잠시 후 다시 시도해 주세요." };
  }
}

export const login = (username: string, password: string, name = "") => postAuth("/api/auth/login", { username, password, name });
/** 직원 — 권한은 게스트와 같고, 이름이 있어 내 서명함을 쓴다 */
export const loginStaff = (name: string, password: string) => postAuth("/api/auth/login-staff", { name, password });
export const loginGuest = () => postAuth("/api/auth/login-guest");

export async function logout(): Promise<void> {
  await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" }).catch(() => {});
}

/** 직원 로그인 비밀번호 바꾸기(관리자) — null이면 해제 */
export async function saveStaffPassword(password: string | null): Promise<void> {
  const res = await fetch("/api/auth/staff", { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ password }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "저장하지 못했습니다.");
}
