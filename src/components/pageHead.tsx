/**
 * 화면 머리(2026-12-24) — 목록 화면의 제목 줄과, 문서를 열었을 때 휴대폰 상단바·하단 메뉴를 바꾸는 약속.
 * PC: 제목 · 설명 · 버튼이 한 줄. 휴대폰: 제목은 셸이 본문 맨 위에 그리므로 버튼 줄만 남긴다.
 */
import * as React from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

export type DetailHead = { title?: string; onBack?: () => void };
export const ShellContext = React.createContext<{ title: string; setDetail: (h: DetailHead | null) => void; /** 휴대폰 본문 제목 오른쪽 자리 */ headSlot?: HTMLElement | null }>({
  title: "",
  setDetail: () => undefined,
});

/** 문서를 보거나 쓰는 동안 부른다 — 휴대폰 하단 메뉴를 숨겨 잘못 눌러 내용을 잃지 않게 하고,
 *  onBack을 주면 상단바에 '뒤로'가, title을 주면 본문 맨 위에 제목이 나온다 */
export function useDetailHead(title?: string, onBack?: () => void, off = false) {
  const { setDetail } = React.useContext(ShellContext);
  const back = React.useRef(onBack);
  back.current = onBack;
  const hasBack = !!onBack;
  React.useEffect(() => {
    if (off) return;
    setDetail({ title, onBack: hasBack ? () => back.current?.() : undefined });
    return () => setDetail(null);
  }, [title, hasBack, off, setDetail]);
}

/** 휴대폰 — 셸이 그리는 제목 오른쪽에 버튼을 띄운다(정렬·필터). PC에서는 제목 줄째 숨으므로 PageHead에 따로 넣는다 */
export function PhoneHeadActions({ children }: { children: React.ReactNode }) {
  const { headSlot } = React.useContext(ShellContext);
  return headSlot ? createPortal(children, headSlot) : null;
}

/** 목록 옆에 서식을 나란히 두는 PC 폭(2026-12-25) — 작업평가·상시평가. 좁으면 예전처럼 목록 → 문서로 넘어간다 */
export const useSplit = () => useMedia("(min-width: 1200px)");

/** 화면 폭 조건 */
export function useMedia(query: string) {
  const [on, setOn] = React.useState(() => typeof window !== "undefined" && window.matchMedia(query).matches);
  React.useEffect(() => {
    const mq = window.matchMedia(query);
    // 인쇄하는 동안에는 종이 폭으로 바뀌어 판정된다 — 화면 짜임이 뒤집혀 엉뚱한 것이 찍히지 않게 그대로 둔다
    const f = () => !window.matchMedia("print").matches && setOn(mq.matches);
    f();
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [query]);
  return on;
}

export function PageHead({ desc, children, className }: { desc?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  const { title } = React.useContext(ShellContext);
  return (
    <div className={cn("no-print flex items-center gap-3", !children && "max-md:hidden", className)}>
      <h1 className="hidden shrink-0 text-[22px] leading-tight font-extrabold md:block">{title}</h1>
      {/* 태블릿 세로처럼 좁으면 설명은 빼고 자리만 둔다 — 한 글자씩 세로로 접히지 않게 */}
      <p className="hidden min-w-0 flex-1 text-sm text-muted-foreground md:block"><span className="hidden lg:inline">{desc}</span></p>
      <div className="flex min-w-0 flex-1 flex-wrap items-center justify-end gap-2 md:flex-none">{children}</div>
    </div>
  );
}

/** 여러 갈래 가운데 하나 고르기 — 위험성평가(정기·작업·상시), 작업중지권(작업중지·우선조치) */
export function Segment<K extends string>({ items, value, onChange, label, className }: { items: { key: K; label: string; count?: number }[]; value: K; onChange: (k: K) => void; label: string; className?: string }) {
  return (
    <div role="group" aria-label={label} className={cn("no-print flex w-full rounded-xl bg-[#eef1f2] p-1 md:w-fit", className)}>
      {items.map((t) => (
        <button
          key={t.key}
          type="button"
          aria-pressed={value === t.key}
          onClick={() => onChange(t.key)}
          className={cn(
            "h-11 flex-1 rounded-[9px] px-2 text-[15px] md:text-sm whitespace-nowrap transition-colors md:h-9 md:flex-none md:px-4",
            value === t.key ? "bg-background font-bold" : "font-medium text-muted-foreground hover:text-foreground",
          )}
        >
          {t.label}
          {t.count !== undefined && <span className="ml-1 tabular-nums">{t.count}</span>}
        </button>
      ))}
    </div>
  );
}

/** 누르면 그 조건만 보는 칩 줄 */
export function FilterPills<K extends string>({ items, value, onChange, className }: { items: { key: K; label: string; count: number }[]; value: K; onChange: (k: K) => void; className?: string }) {
  return (
    <div className={cn("no-print no-scrollbar flex gap-1.5 overflow-x-auto", className)}>
      {items.map((c) => (
        <button
          key={c.key}
          type="button"
          aria-pressed={value === c.key}
          onClick={() => onChange(c.key)}
          className={cn(
            "h-11 shrink-0 rounded-full border px-3.5 text-sm font-bold whitespace-nowrap transition-colors md:h-10",
            value === c.key ? "border-ink bg-ink text-white" : "border-field bg-background hover:bg-muted",
          )}
        >
          {c.label} <span className="tabular-nums">{c.count}</span>
        </button>
      ))}
    </div>
  );
}

export function ProgressBar({ value, className }: { value: number; className?: string }) {
  return (
    <span className={cn("block h-2 overflow-hidden rounded-full bg-[#e3e8ea]", className)}>
      <span className="block h-full rounded-full bg-[#00a875]" style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
    </span>
  );
}
