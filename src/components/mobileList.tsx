/**
 * 모바일 카드 리스트(2026-12-04, 2026-12-24 개편) — 휴대폰에서는 표 대신 한 건을 카드 한 장으로.
 *  윗줄: [칩] 보조정보 ……… 날짜 · 아랫줄: 제목(두 줄까지, 말줄임으로 숨기지 않게)
 *  group이 있으면 같은 묶음(예: 2026년 12월)끼리 머리글을 단다. PC(md 이상)에서는 숨는다 — 표는 그대로.
 */
import * as React from "react";
import { FoldHead } from "@/components/signGroup";
import { cn } from "@/lib/utils";

export type MobileItem = {
  key: string;
  chips?: { label: string; tone?: "red" | "amber" | "green" | "blue" | "gray" | "violet" | /** BP 안전포털 작업에 연결됨 */ "bp" }[];
  title: React.ReactNode;
  sub?: React.ReactNode;
  right?: React.ReactNode;
  urgent?: boolean;
  thumb?: React.ReactNode;
  group?: string;
  /** 묶음 머리글 색 */
  groupClass?: string;
  /** 묶음을 접고 펼칠 수 있을 때 — 지금 펼쳐져 있는가와 누를 때 할 일 */
  groupOpen?: boolean;
  onGroup?: () => void;
  /** 묶음 안의 작은 머리글(달) — 한 묶음이 여러 달에 걸칠 때만 나온다 */
  month?: string;
  /** 제목 오른쪽 표시(서명 배지) */
  badge?: React.ReactNode;
  onClick?: () => void;
};

const TONE: Record<string, string> = {
  red: "bg-[#fbe3e3] text-[#a91f1f]",
  amber: "bg-[#fff0c7] text-[#7a4b00]",
  green: "bg-[#ddf5ea] text-[#0a6b4b]",
  blue: "bg-[#e5edff] text-[#1d46b8]",
  violet: "bg-[#e5edff] text-[#1d46b8]",
  gray: "bg-secondary text-foreground",
  bp: "bg-emerald-600 text-white",
};

/** 상단 요약 칩 — 누르면 그 상태만 보기(다시 누르면 전체) */
export function SummaryChips({ items, value, onChange, extra }: { items: { key: string; label: string; count: number; tone?: string }[]; value: string; onChange: (k: string) => void; /** 칩 오른쪽에 붙박는 버튼(필터) */ extra?: React.ReactNode }) {
  const chips = (
    <div className={cn("no-print no-scrollbar -ml-4 flex gap-1.5 overflow-x-auto pl-4 md:hidden", extra ? "min-w-0 flex-1" : "-mr-4 pr-4")}>
      {items.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-pressed={value === c.key}
          onClick={() => onChange(value === c.key ? "" : c.key)}
          className={cn("h-11 shrink-0 rounded-full border px-3 text-sm font-bold whitespace-nowrap", value === c.key ? "border-ink bg-ink text-white" : "border-field bg-background")}
        >
          {c.label} <span className="tabular-nums">{c.count}</span>
        </button>
      ))}
    </div>
  );
  return extra ? <div className="no-print flex items-center gap-2 md:hidden">{chips}{extra}</div> : chips;
}

export function MobileList({ items, empty }: { items: MobileItem[]; empty?: React.ReactNode }) {
  if (!items.length) return <div className="no-print rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground border md:hidden">{empty ?? "항목이 없습니다."}</div>;
  const out: React.ReactNode[] = [];
  let last: string | undefined, lastMonth: string | undefined;
  const months = new Map<string, Set<string>>();
  for (const it of items) if (it.group && it.month) months.set(it.group, (months.get(it.group) ?? new Set()).add(it.month));
  for (const it of items) {
    if (it.group && it.group !== last) {
      out.push(it.onGroup ? <FoldHead key={`g-${it.group}`} label={it.group} open={it.groupOpen !== false} onToggle={it.onGroup} className={cn("min-h-11 rounded-xl px-1 text-sm", it.groupClass ?? "text-muted-foreground")} /> : <div key={`g-${it.group}`} className={cn("px-1 pt-3 text-sm font-bold first:pt-0", it.groupClass ?? "text-muted-foreground")}>{it.group}</div>);
      last = it.group;
      lastMonth = undefined;
    }
    if (it.groupOpen === false) continue;
    if (it.group && it.month && it.month !== lastMonth && months.get(it.group)!.size > 1) {
      out.push(<div key={`m-${it.group}-${it.month}`} className="px-1 pt-1 text-xs text-muted-foreground">{it.month}</div>);
      lastMonth = it.month;
    }
    out.push(
      <button key={it.key} type="button" onClick={it.onClick} className="flex w-full items-center gap-3 rounded-2xl bg-card px-4 py-3 text-left border active:bg-muted">
        <span className="min-w-0 flex-1">
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {it.chips?.map((c, i) => (
              <span key={i} className={cn("shrink-0 rounded-full px-2 py-0.5 text-xs leading-[18px] font-bold", TONE[c.tone ?? "gray"])}>{c.label}</span>
            ))}
            <span className="min-w-0 flex-1 truncate">{it.sub}</span>
            {it.right && <span className="shrink-0 tabular-nums">{it.right}</span>}
          </span>
          <span className="mt-1 flex items-center gap-2.5"><b className="line-clamp-3 min-w-0 flex-1 text-[15px] leading-snug break-keep">{it.title}</b>{it.badge}</span>
        </span>
        {it.thumb}
      </button>,
    );
  }
  return <div className="no-print space-y-2 md:hidden">{out}</div>;
}

/** "2026-12-04" → "2026년 12월" */
export const monthGroup = (d?: string) => (d && /^\d{4}-\d{2}/.test(d) ? `${d.slice(0, 4)}년 ${Number(d.slice(5, 7))}월` : "날짜 없음");
/** "2026-12-04" → "12.4" */
export const shortDate = (d?: string) => (d && /^\d{4}-\d{2}-\d{2}/.test(d) ? `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}` : "");
