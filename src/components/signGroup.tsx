/**
 * 문서 목록의 '서명 필요 / 서명 완료' 나누기(2026-12-30, 시안 3안) — 작업평가 · TBM · 일일교육이 함께 쓴다.
 * 서명이 남은 문서를 맨 위에 모으고, 묶음 안에서는 원래 순서(최근 날짜순)를 지킨다.
 */
import * as React from "react";
import { Check, PenLine } from "lucide-react";
import { TD, TR } from "@/components/ui";

export type Slot = { name?: string; sign?: string };

/** 아직 서명하지 않은 사람 수 — 한 사람이 여러 칸(평가자이면서 참여자)이어도 한 명으로 센다. 이름이 빈 칸은 각각 한 명 */
export function unsignedPeople(slots: Slot[]): number {
  const names = new Set<string>();
  slots.forEach((s, i) => { if (!s.sign) names.add(s.name?.replace(/\s+/g, "") || `#${i}`); });
  return names.size;
}

/** 서명 필요 → 서명 완료 순으로. 묶음 안의 순서는 그대로 */
export const unsignedFirst = <T,>(list: T[], done: (v: T) => boolean): T[] => [...list.filter((v) => !done(v)), ...list.filter(done)];

export const signGroupLabel = (done: boolean, count: number) => `${done ? "서명 완료" : "서명 필요"} ${count}건`;
export const SIGN_TODO = "text-[#9a4300]";

export function SignBadge({ done, left }: { done: boolean; left: number }) {
  return done ? (
    <span className="inline-flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground"><Check className="size-3.5" />완료</span>
  ) : (
    <span className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full bg-[#b34700] px-2.5 text-[13px] font-bold whitespace-nowrap text-white"><PenLine className="size-[13px]" />미서명{left > 0 && ` ${left}명`}</span>
  );
}

/** 표(태블릿)의 묶음 머리 줄 */
export function SignGroupRow({ done, count, span }: { done: boolean; count: number; span: number }) {
  return (
    <TR className="bg-muted hover:bg-muted">
      <TD colSpan={span} className={`py-2 text-sm font-bold ${done ? "text-muted-foreground" : SIGN_TODO}`}>{signGroupLabel(done, count)}</TD>
    </TR>
  );
}

/** PC 2열에서 고른 문서가 없을 때 보여 줄 문서 — 서명이 끝나 순서가 바뀌어도 보던 문서를 그대로 둔다 */
export function useKeepView() {
  const last = React.useRef<string | null>(null);
  return <T extends { id: string }>(list: T[], openId: string | null): T | null => {
    const v = list.find((x) => x.id === openId) ?? list.find((x) => x.id === last.current) ?? list[0] ?? null;
    last.current = v?.id ?? null;
    return v;
  };
}
