/**
 * 누가 어느 서명 칸에 서명할 수 있는가(2026-12-30) — 화면과 서버가 이 파일 하나를 같이 쓴다.
 * - 칸에 적힌 이름과 로그인한 이름이 같아야 서명한다. 관리자도 남의 칸에는 서명하지 못한다(지우기만 된다).
 * - 외부업체 사람은 계정이 없어 현장 기기에서 바로 서명한다. 다만 그 이름이 직원 명단에 있으면 본인만 된다.
 */
import type { JobAssessment } from "./jobAssessment";
import { isEducation, type RoutineDoc } from "./routine";
import type { Training } from "./types";

export const nameKey = (v?: string) => (v ?? "").replace(/\s+/g, "");
export type SignOwner = { name: string; external: boolean };
export type Signer = { me: string; admin: boolean; staff: string[] };

export function jobOwner(v: JobAssessment, target: string): SignOwner | null {
  if (target === "evaluator") return { name: v.evaluator, external: false };
  if (target === "approver") return { name: v.approvedBy, external: false };
  if (target.startsWith("row:")) {
    const r = v.rows.find((x) => x.id === target.slice(4));
    return r ? { name: r.owner, external: false } : null;
  }
  const p = v.participants.find((x) => x.id === target);
  return p ? { name: p.name, external: !!p.external } : null;
}
export function routineOwner(v: RoutineDoc, target: string): SignOwner | null {
  if (isEducation(v)) {
    const a = v.attendees.find((x) => x.id === target);
    return a ? { name: a.name, external: false } : null;
  }
  if (target === "leader") return { name: v.leaderName, external: false };
  const p = v.participants.find((x) => x.id === target);
  return p ? { name: p.name, external: !!p.external } : null;
}
/** 실시서·공람표에는 외부 표시가 없다 — 직원 명단에 없는 이름은 직접 추가한 협력업체 사람으로 본다 */
export function trainingOwner(v: Training, target: string): SignOwner | null {
  const a = v.attendees.find((x) => x.id === target);
  return a ? { name: a.name, external: true } : null;
}

/** 본인 확인 없이 현장 기기에서 받는 칸인가 */
export const openSlot = (o: SignOwner, staff: string[]) => o.external && !staff.some((n) => nameKey(n) === nameKey(o.name));

/** 서명할 수 없으면 까닭을, 할 수 있으면 null을 준다 */
export function signRefusal(o: SignOwner, who: Signer): string | null {
  if (openSlot(o, who.staff)) return null;
  const name = nameKey(o.name);
  if (!name) return "이름이 비어 있는 칸에는 서명할 수 없습니다.";
  if (name === nameKey(who.me)) return null;
  return who.me ? `${name} 님 본인만 서명할 수 있습니다. 본인 이름으로 로그인해 주세요.` : who.admin ? "관리자 로그인으로는 서명할 수 없습니다. 직원으로 로그인해 주세요." : "본인 이름으로 로그인해야 서명할 수 있습니다.";
}
/** 받은 서명을 지울 수 있는가 — 본인과 관리자만 */
export const clearRefusal = (o: SignOwner, who: Signer): string | null =>
  who.admin || !signRefusal(o, who) ? null : "서명은 본인이나 관리자만 지울 수 있습니다.";
