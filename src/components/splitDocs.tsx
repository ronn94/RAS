/**
 * PC 2열(2026-12-25) — 왼쪽 문서 목록, 오른쪽 고른 문서의 원본 서식. 작업평가 · TBM · 일일교육이 함께 쓴다.
 * 폭이 좁으면(useSplit) 쓰지 않고 예전처럼 표 → 문서 화면으로 넘어간다.
 */
import * as React from "react";
import { Ellipsis, Lock, LockOpen, Maximize, Pencil, Printer, Search, Trash2 } from "lucide-react";
import { Button, Select } from "@/components/ui";
import { Popup } from "@/components/shell";
import { FilterButton, FilterPicked, type PhoneFilter } from "@/components/phoneList";
import { cn } from "@/lib/utils";
import { FoldHead, SIGN_TODO, SignBadge, signGroupLabel, type SignFold } from "@/components/signGroup";
import { printDoc } from "@/lib/printDoc";

const DOW = ["일", "월", "화", "수", "목", "금", "토"];
/** '12.24 목' */
export function shortDay(date: string): string {
  const [y, m, d] = (date || "").split("-").map(Number);
  return y && m && d ? `${m}.${d} ${DOW[new Date(y, m - 1, d).getDay()]}` : "일자 미입력";
}

export type SplitItem = { id: string; title: string; sub: string; chip?: { label: string; className: string }; bp?: boolean; /** 아직 서명하지 않은 사람 수 */ left: number; done: boolean; /** 서명 없음으로 정리한 칸이 있을 때 "서명 없음 3" */ none?: string };
export type SplitMenu = { locked: boolean; canLock: boolean; onLock: () => void; canDelete: boolean; onDelete: () => void };
type Filter = { label: string; value: string; onChange: (v: string) => void; all: string; options: { value: string; label: string }[] };

export function SplitDocs({ items, fold, selected, onSelect, filters = [], pick, query, onQuery, placeholder, empty, children }: {
  items: SplitItem[];
  /** 서명 필요 · 서명 완료 접기 */
  fold: SignFold;
  selected: string | null;
  onSelect: (id: string) => void;
  filters?: Filter[];
  /** 드롭다운 대신 '골라 보기' 창을 쓰는 목록 */
  pick?: PhoneFilter[];
  query: string;
  onQuery: (v: string) => void;
  placeholder: string;
  empty: string;
  /** 오른쪽 — 고른 문서의 미리보기 */
  children: React.ReactNode;
}) {
  const list = React.useRef<HTMLUListElement>(null);
  // 알림 등으로 아래쪽 문서가 골라져 들어오면 목록도 그 자리를 보여 준다
  React.useEffect(() => {
    const ul = list.current, li = ul?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    if (!ul || !li) return;
    const a = ul.getBoundingClientRect(), b = li.getBoundingClientRect();
    if (b.top < a.top) ul.scrollTop -= a.top - b.top;
    else if (b.bottom > a.bottom) ul.scrollTop += b.bottom - a.bottom;
  }, [selected]);
  const onKey = (e: React.KeyboardEvent) => {
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    const shown = items.filter((x) => fold.isOpen(x.done)); // 접힌 묶음은 건너뛴다
    const next = step && shown[shown.findIndex((x) => x.id === selected) + step];
    if (!step) return;
    e.preventDefault();
    if (!next) return;
    onSelect(next.id);
    list.current?.querySelectorAll<HTMLButtonElement>("button[data-doc]")[shown.indexOf(next)]?.focus({ preventScroll: true });
  };
  return (
    <div className="split-docs">
      <section className="no-print flex min-h-0 flex-col gap-3" aria-label="문서 목록">
        <div className="flex shrink-0 gap-2">
          {pick && <FilterButton filters={pick} shown={items.length} />}
          {filters.map((f) => (
            <Select key={f.label} aria-label={f.label} className="w-auto shrink-0 font-bold" value={f.value} onChange={(e) => f.onChange(e.target.value)}>
              <option value="">{f.all}</option>
              {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
            </Select>
          ))}
          <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-field bg-background px-3 text-muted-foreground focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/30">
            <Search className="size-[18px] shrink-0" />
            <input type="search" aria-label={placeholder} placeholder={placeholder} value={query} onChange={(e) => onQuery(e.target.value)} className="w-full min-w-0 bg-transparent text-[15px] text-foreground outline-none placeholder:text-muted-foreground" />
          </label>
        </div>
        {pick && <FilterPicked filters={pick} shown={items.length} className="shrink-0" />}
        {items.length ? (
          <ul ref={list} onKeyDown={onKey} className="scroll-slim min-h-0 divide-y overflow-y-auto rounded-2xl border bg-card">
            {items.map((x, i) => {
              const on = x.id === selected;
              const head = i === 0 || items[i - 1].done !== x.done;
              const open = fold.isOpen(x.done);
              if (!open && !head) return null;
              return (
                <li key={x.id}>
                  {head && <FoldHead label={signGroupLabel(x.done, items.filter((y) => y.done === x.done).length)} open={open} onToggle={() => fold.toggle(x.done)} className={cn("min-h-10 bg-muted px-[18px] text-[13px]", open && "border-b", x.done ? "text-muted-foreground" : SIGN_TODO)} />}
                  {open && <button type="button" data-doc aria-current={on} onClick={() => onSelect(x.id)} className={cn("flex min-h-[67px] w-full items-center gap-3 py-2 pr-3.5 pl-[18px] text-left outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset", on ? "bg-accent shadow-[inset_4px_0_0_#00a875]" : "hover:bg-muted")}>
                    <span className="min-w-0 flex-1">
                      <b className="line-clamp-3 text-[15px] leading-snug break-keep wrap-anywhere">{x.title}</b>
                      <span className="mt-0.5 block truncate text-[13px] text-muted-foreground">
                        {x.bp && <span className="mr-1.5 rounded bg-emerald-600 px-1 text-[11px] font-bold text-white" title="BP 안전포털 작업에 연결됨">BP</span>}
                        {x.sub}
                      </span>
                    </span>
                    {x.chip && <span className={cn("shrink-0 rounded-full px-2.5 py-0.5 text-[13px] font-bold whitespace-nowrap", x.chip.className)}>{x.chip.label}</span>}
                    <SignBadge done={x.done} left={x.left} none={x.none} />
                  </button>}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="py-10 text-center text-sm text-muted-foreground">{empty}</p>
        )}
      </section>
      {children ?? <div className="no-print rounded-2xl border bg-soft" />}
    </div>
  );
}

/** 오른쪽 칸 — 제목 · 크게 보기 · 인쇄 · 수정 · 잠금/삭제 · 서명하기, 아래에 서식 */
export function DocPane({ title, sub, canSign, onSign, canEdit, onEdit, menu, children }: {
  title: string;
  sub: string;
  canSign: boolean;
  onSign: () => void;
  canEdit: boolean;
  onEdit: () => void;
  menu: SplitMenu;
  children: React.ReactNode;
}) {
  const [big, setBig] = React.useState(false);
  React.useEffect(() => {
    if (!big) return;
    // 서명 창이 떠 있으면 Esc는 그 창만 닫는다
    const key = (e: KeyboardEvent) => e.key === "Escape" && !document.querySelector('[role="dialog"]') && setBig(false);
    document.addEventListener("keydown", key, true);
    return () => document.removeEventListener("keydown", key, true);
  }, [big]);
  const locked = menu.locked && !menu.canLock;
  const row = "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-muted disabled:opacity-45 disabled:hover:bg-transparent [&_svg]:size-5";
  return (
    <section aria-label="문서 미리보기" className={cn("no-print split-view", big && "big")}>
      <header className="flex shrink-0 items-center gap-2 border-b py-[11px] pr-3.5 pl-[18px]">
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base leading-snug font-bold" title={title}>{title}</h2>
          <p className="flex items-center gap-1 truncate text-[13px] text-muted-foreground">{menu.locked && <Lock className="size-3.5 shrink-0" aria-label="잠긴 문서" />}{sub}</p>
        </div>
        {!big && <Button variant="outline" size="icon" aria-label="크게 보기" title="크게 보기" onClick={() => setBig(true)}><Maximize /></Button>}
        <Button variant="outline" size="icon" aria-label="인쇄" title="인쇄" onClick={() => printDoc()}><Printer /></Button>
        <Button variant="outline" onClick={onEdit} disabled={!canEdit || locked} title={!canEdit ? "수정 권한이 없습니다 (설정 → 게스트 권한)" : locked ? "잠긴 문서입니다 — 서명 접수가 끝나면 저절로 잠깁니다" : "작성화면에서 고칩니다"}><Pencil />수정</Button>
        {(menu.canLock || menu.canDelete) && (
          <Popup label="잠금·삭제" className="w-44" triggerClassName="grid size-10 place-content-center rounded-xl border border-field bg-background hover:bg-muted [&_svg]:size-5" trigger={<Ellipsis />}>
            {(close) => (
              <>
                {menu.canLock && <button type="button" className={row} onClick={() => { close(); menu.onLock(); }}>{menu.locked ? <LockOpen /> : <Lock />}{menu.locked ? "잠금 해제" : "잠금"}</button>}
                <button type="button" className={cn(row, "text-destructive")} disabled={!menu.canDelete} onClick={() => { close(); menu.onDelete(); }}><Trash2 />삭제</button>
              </>
            )}
          </Popup>
        )}
        <Button onClick={onSign} disabled={!canSign} title={canSign ? undefined : "서명 권한이 없거나 잠긴 문서입니다"}>서명하기</Button>
        {big && <Button variant="outline" onClick={() => setBig(false)}>닫기</Button>}
      </header>
      {children}
    </section>
  );
}
