import * as React from "react";
import { clearRefusal, nameKey, signRefusal, type SignOwner, type Signer } from "@/lib/signRule";
import { useStore } from "@/store";

/** 화면에서 쓰는 서명 규칙 — 서버도 같은 파일(lib/signRule)로 한 번 더 막는다 */
export type SignGuard = {
  me: string;
  /** 서명할 수 없는 까닭(없으면 null). name: '미정' 자리에 지금 적은 이름 */
  refuse: (target: string, name?: string) => string | null;
  /** 받은 서명을 지울 수 없는 까닭 */
  clear: (target: string) => string | null;
  /** 내 이름이 적힌 칸인가 */
  mine: (target: string) => boolean;
  /** 외부업체 칸인가 */
  external: (target: string) => boolean;
};

export function useSigner(): Signer {
  const { identity, settings } = useStore();
  return React.useMemo(() => ({ me: identity.name, admin: identity.role === "admin", staff: settings.staff }), [identity, settings.staff]);
}

export function useSignGuard(owner: (target: string) => SignOwner | null): SignGuard {
  const who = useSigner();
  const of = (t: string) => owner(t) ?? { name: "", external: false };
  return {
    me: who.me,
    refuse: (t, name) => signRefusal(name === undefined ? of(t) : { ...of(t), name }, who),
    clear: (t) => clearRefusal(of(t), who),
    mine: (t) => !!who.me && nameKey(of(t).name) === nameKey(who.me),
    external: (t) => of(t).external,
  };
}
export const SIGN_RULE = "본인 이름 칸에만 서명할 수 있습니다. 외부업체 참여자는 이 기기에서 바로 서명하면 됩니다.";
