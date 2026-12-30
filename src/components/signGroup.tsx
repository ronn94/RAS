/**
 * 문서 목록의 '서명 필요 / 서명 완료' 나누기(2026-12-30, 시안 3안) — 작업평가 · TBM · 일일교육이 함께 쓴다.
 * 서명이 남은 문서를 맨 위에 모으고, 묶음 안에서는 원래 순서(최근 날짜순)를 지킨다.
 */
import * as React from "react";
import { Check, ChevronDown, PenLine } from "lucide-react";
import { TD, TR } from "@/components/ui";
import { cn } from "@/lib/utils";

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

export function SignBadge({ done, left, none }: { done: boolean; left: number; /** "서명 없음 3" — 사유를 남겨 정리한 칸이 있는 문서 */ none?: string }) {
  if (done && none) return <span className="inline-flex h-[26px] shrink-0 items-center rounded-full bg-secondary px-2.5 text-[13px] font-bold whitespace-nowrap">완료 · {none}</span>;
  return done ? (
    <span className="inline-flex shrink-0 items-center gap-1 text-[13px] text-muted-foreground"><Check className="size-3.5" />완료</span>
  ) : (
    <span className="inline-flex h-[26px] shrink-0 items-center gap-1 rounded-full bg-[#b34700] px-2.5 text-[13px] font-bold whitespace-nowrap text-white"><PenLine className="size-[13px]" />미서명{left > 0 && ` ${left}명`}</span>
  );
}

export type SignFold = { isOpen: (done: boolean) => boolean; toggle: (done: boolean) => void };
/** 화면을 옮겨 다녀도 접어 둔 대로 둔다. 새로고침하면 처음 상태(서명 필요 펼침 · 서명 완료 접힘)로 돌아간다 */
const folds = new Map<string, { todo: boolean; done: boolean }>();
/** 묶음 접기·펼치기. 검색하거나 조건을 고른 동안에는 찾은 문서가 접힌 묶음에 숨지 않게 둘 다 펼쳐서 시작한다 */
export function useSignFold(page: string, query: string): SignFold {
  const searching = !!query.trim();
  const key = searching ? `${page}:search` : page;
  const [, redraw] = React.useReducer((n: number) => n + 1, 0);
  React.useEffect(() => { if (!searching) folds.delete(`${page}:search`); }, [searching, page]);
  const now = folds.get(key) ?? { todo: true, done: searching };
  return {
    isOpen: (done) => (done ? now.done : now.todo),
    toggle: (done) => { folds.set(key, done ? { ...now, done: !now.done } : { ...now, todo: !now.todo }); redraw(); },
  };
}

/** 묶음 머리 — 누르면 접히고 펼쳐진다 */
export function FoldHead({ label, open, onToggle, className }: { label: string; open: boolean; onToggle: () => void; className?: string }) {
  return (
    <button type="button" aria-expanded={open} onClick={onToggle} className={cn("flex w-full items-center justify-between gap-2 text-left font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", className)}>
      {label}
      <span className="flex items-center gap-1 text-[13px] font-medium text-muted-foreground">{open ? "접기" : "펼치기"}<ChevronDown className={cn("size-4 transition-transform", open && "rotate-180")} /></span>
    </button>
  );
}

/** 표(태블릿)의 묶음 머리 줄 */
export function SignGroupRow({ done, count, span, fold }: { done: boolean; count: number; span: number; fold: SignFold }) {
  return (
    <TR className="bg-muted hover:bg-muted">
      <TD colSpan={span} className="p-0!"><FoldHead label={signGroupLabel(done, count)} open={fold.isOpen(done)} onToggle={() => fold.toggle(done)} className={cn("min-h-11 justify-start gap-3 px-3 text-sm", done ? "text-muted-foreground" : SIGN_TODO)} /></TD>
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
