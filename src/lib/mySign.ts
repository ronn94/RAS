/**
 * 내 정보에 저장한 전자서명(2026-12-30, 작업허가서와 같은 방식) — 서버에 이름별로 하나 두고,
 * 화면에서는 로그인할 때 한 번 받아 쓴다. 이름 없이 들어왔거나 로그인 없이 여는 화면에서는 쓰지 않는다.
 */
import * as React from "react";

type State = { name: string; sign: string; /** 서버가 이 접속에 저장 서명을 허락하는가 */ allowed: boolean };
let state: State = { name: "", sign: "", allowed: false };
const subs = new Set<() => void>();
const set = (v: State) => { state = v; subs.forEach((f) => f()); };

export async function initMySign(name: string): Promise<void> {
  if (!name) return set({ name: "", sign: "", allowed: false });
  const res = await fetch("/api/me/sign", { credentials: "same-origin" }).catch(() => null);
  const v = res?.ok ? ((await res.json()) as { sign: string; allowed: boolean }) : { sign: "", allowed: false };
  set({ name, ...v });
}
export async function saveMySign(sign: string): Promise<void> {
  const res = await fetch("/api/me/sign", { method: "PUT", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify({ sign }) });
  if (!res.ok) throw new Error(((await res.json().catch(() => ({}))) as { error?: string }).error || "저장하지 못했습니다.");
  set({ ...state, sign });
}
export function useMySign(): State {
  return React.useSyncExternalStore((f) => { subs.add(f); return () => { subs.delete(f); }; }, () => state);
}
/** 칸 이름표에 내 이름이 낱말로 들어 있는가(김진 ≠ 김진곤, "평가자 · 김진" 은 맞음) */
export const isMine = (who: string | undefined, name: string) =>
  !!name && !!who && (who.replace(/\s+/g, "") === name || who.split(/[^가-힣A-Za-z0-9]+/).includes(name));
