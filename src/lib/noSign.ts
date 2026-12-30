/**
 * '서명 없음' 사유(2026-12-30, 시안 1안) — 서명을 받을 수 없는 사람을 관리자가 까닭과 함께 정리한다(작업평가).
 * - 서명한 것으로 바꾸지 않는다. 목록·원본 서식·인쇄물에 '서명 없음'이 그대로 드러난다.
 * - 평가자·승인자는 정리할 수 없다. 반드시 본인이 서명한다.
 * - 본인이 서명하거나 칸의 이름이 바뀌면 사유는 효력을 잃고, 다음 저장 때 지워진다.
 */
import type { JobAssessment, JobNoSign } from "./jobAssessment";

/** 외부 작업자 이름이 하나도 없는 문서 — 사람 칸이 없으므로 명단 자체에 사유를 남긴다 */
export const NO_ROSTER = "external";
export const NO_SIGN_REASONS = ["BP 연계 전 작업", "현장 철수", "퇴사", "연락 안 됨"];
export const NO_SIGN_MAX = 100;

const key = (v?: string) => (v ?? "").replace(/\s+/g, "");
export type NoSignSlot = { target: string; name: string; role: string; sec: "internal" | "external" | "owner" | "roster"; signed: boolean };

/** 정리할 수 있는 칸 — 참여자와 담당자, 그리고 비어 있는 외부 명단 */
export function noSignSlots(v: JobAssessment): NoSignSlot[] {
  const out: NoSignSlot[] = (v.participants ?? []).map((p) => ({ target: p.id, name: p.name.trim(), role: p.external ? "외부 참여자" : "내부 참여자", sec: p.external ? "external" : "internal", signed: !!p.sign }));
  for (const r of v.rows ?? []) if (r.owner.trim()) out.push({ target: `row:${r.id}`, name: r.owner.trim(), role: `${r.stepName || "작업"} 담당자`, sec: "owner", signed: !!r.ownerSign });
  if (v.externalJoin && !(v.participants ?? []).some((p) => p.external)) out.push({ target: NO_ROSTER, name: "외부 작업자 명단", role: "이름과 서명이 없음", sec: "roster", signed: false });
  return out;
}

/** 지금 효력이 있는 사유만 — 서명이 들어왔거나 이름이 바뀐 칸은 뺀다 */
export function noSignList(v: JobAssessment): (NoSignSlot & { why: JobNoSign })[] {
  if (!v.noSign) return [];
  return noSignSlots(v).flatMap((s) => {
    const why = Object.hasOwn(v.noSign!, s.target) ? v.noSign![s.target] : undefined;
    return why && !s.signed && key(why.name) === key(s.name) ? [{ ...s, why }] : [];
  });
}
export const noSignMap = (v: JobAssessment) => new Map(noSignList(v).map((x) => [x.target, x.why]));

/** 효력을 잃은 사유를 문서에서 지운다 — 서명을 받거나 저장할 때마다 부른다 */
export function cleanNoSign(v: JobAssessment): void {
  if (!v.noSign) return;
  const live = noSignList(v);
  v.noSign = live.length ? Object.fromEntries(live.map((x) => [x.target, x.why])) : undefined;
}

/** 목록 표시 — "서명 없음 3" */
export function noSignLabel(v: JobAssessment): string {
  const list = noSignList(v), n = list.filter((x) => x.sec !== "roster").length;
  return n ? `서명 없음 ${n}` : list.length ? "외부 명단 없음" : "";
}

export const noSignDay = (at: number) => { const d = new Date(at + 9 * 3600e3); return d.toISOString().slice(0, 10).replaceAll("-", "."); };

/** 원본 서식에 넣는 한 줄 — 사유·처리한 사람·날짜가 같은 사람끼리 묶는다 */
export function noSignNotes(v: JobAssessment, sec: NoSignSlot["sec"]): string[] {
  const groups = new Map<string, NoSignSlot[]>();
  for (const x of noSignList(v)) if (x.sec === sec) { const k = `${x.why.reason} (${x.why.by}, ${noSignDay(x.why.at)})`; groups.set(k, [...(groups.get(k) ?? []), x]); }
  return [...groups].map(([k, list]) => sec === "roster" ? `※ 외부 작업자 명단과 서명 없음: ${k}` : sec === "owner" ? `※ 담당자 서명 없음(${[...new Set(list.map((x) => x.name))].join(", ")}): ${k}` : `※ 서명 없음 ${list.length}명: ${k}`);
}
