/**
 * 모바일 카드 리스트(2026-12-04) — 휴대폰에서는 표 대신 한 건을 2줄 카드로 보여 준다.
 *  1줄: [칩] 제목 ……… 오른쪽(날짜)   2줄: 보조정보(작게)
 *  급한 건(urgent)은 왼쪽에 빨간 세로줄. group이 있으면 같은 묶음(예: 2026년 12월)끼리 머리글을 단다.
 *  PC(md 이상)에서는 숨는다 — 표는 그대로.
 */
import * as React from "react";
import { ChevronRight } from "lucide-react";
import { cn } from "@/lib/utils";

export type MobileItem = {
  key: string;
  chips?: { label: string; tone?: "red" | "amber" | "green" | "blue" | "gray" | "violet" }[];
  title: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  urgent?: boolean;
  thumb?: React.ReactNode;
  group?: string;
  onClick?: () => void;
};

const TONE: Record<string, string> = {
  red: "bg-destructive/10 text-destructive",
  amber: "bg-amber-500/15 text-amber-700",
  green: "bg-series-1/10 text-series-1",
  blue: "bg-sky-500/10 text-sky-700",
  violet: "bg-violet-500/10 text-violet-700",
  gray: "bg-muted text-muted-foreground",
};

/** 상단 요약 칩 — 누르면 그 상태만 보기(다시 누르면 전체) */
export function SummaryChips({ items, value, onChange }: { items: { key: string; label: string; count: number; tone?: MobileItem["chips"] extends (infer C)[] | undefined ? C extends { tone?: infer T } ? T : never : never }[]; value: string; onChange: (k: string) => void }) {
  return (
    <div className="no-print flex gap-1.5 overflow-x-auto pb-0.5 md:hidden">
      {items.map((c) => (
        <button
          key={c.key}
          type="button"
          onClick={() => onChange(value === c.key ? "" : c.key)}
          className={cn(
            "shrink-0 rounded-full px-3 py-1 text-xs transition-colors",
            value === c.key ? "bg-foreground text-background" : c.key === "" ? "bg-muted text-foreground" : TONE[c.tone ?? "gray"],
          )}
        >
          {c.label} <b className="tabular-nums">{c.count}</b>
        </button>
      ))}
    </div>
  );
}

export function MobileList({ items, empty }: { items: MobileItem[]; empty?: React.ReactNode }) {
  if (!items.length) return <div className="no-print rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground ring-1 ring-foreground/5 md:hidden">{empty ?? "항목이 없습니다."}</div>;
  const out: React.ReactNode[] = [];
  let last: string | undefined;
  for (const it of items) {
    if (it.group && it.group !== last) {
      out.push(<div key={`g-${it.group}`} className="px-1 pt-2 pb-1 text-xs font-semibold text-muted-foreground first:pt-0">{it.group}</div>);
      last = it.group;
    }
    out.push(
      <button
        key={it.key}
        type="button"
        onClick={it.onClick}
        className={cn(
          "relative flex w-full items-center gap-2.5 overflow-hidden rounded-xl bg-card px-3 py-2.5 text-left ring-1 ring-foreground/5 active:bg-muted/60",
          it.urgent && "before:absolute before:inset-y-0 before:left-0 before:w-1 before:bg-destructive",
        )}
      >
        <div className="min-w-0 flex-1">
          <div className="flex min-w-0 items-center gap-1.5">
            {it.chips?.map((c, i) => (
              <span key={i} className={cn("shrink-0 rounded-md px-1.5 py-0.5 text-[11px] leading-none font-medium", TONE[c.tone ?? "gray"])}>{c.label}</span>
            ))}
            <span className="min-w-0 truncate text-sm font-medium">{it.title}</span>
          </div>
          {it.sub && <div className="mt-0.5 truncate text-xs text-muted-foreground">{it.sub}</div>}
        </div>
        {it.thumb}
        {it.right && <div className="shrink-0 text-right text-xs text-muted-foreground tabular-nums">{it.right}</div>}
        <ChevronRight className="size-4 shrink-0 text-muted-foreground/60" />
      </button>,
    );
  }
  return <div className="no-print space-y-1.5 md:hidden">{out}</div>;
}

/** "2026-12-04" → "2026년 12월" */
export const monthGroup = (d?: string) => (d && /^\d{4}-\d{2}/.test(d) ? `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월` : "날짜 없음");
/** "2026-12-04" → "12.4" */
export const shortDate = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}` : "");
