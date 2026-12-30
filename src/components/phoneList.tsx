/**
 * 휴대폰 목록 머리(2026-12-24, 시안 2안) — 목록 위에는 제목 한 줄만 둔다.
 * 제목을 누르면 평가 종류를 바꾸고, 검색과 팀·연도는 아이콘을 눌러 연다. 새로 만들기는 오른쪽 아래 '+'.
 * 고른 조건은 제목 아래에 칩으로 남겨, 일부만 보고 있다는 것을 알 수 있게 한다.
 */
import * as React from "react";
import { Check, ChevronDown, ListFilter, Plus, Search, X } from "lucide-react";
import { Button } from "@/components/ui";
import { Popup } from "@/components/shell";
import { cn } from "@/lib/utils";

export type PhoneKind = { key: string; label: string; count?: number };
/** 평가 종류 — AssessmentTabs가 내려 주고 각 목록의 제목이 쓴다 */
export const PhoneKindContext = React.createContext<{ items: PhoneKind[]; value: string; onChange: (key: string) => void }>({ items: [], value: "", onChange: () => undefined });

export type PhoneFilter = { label: string; /** 버튼이 많을 때 먼저 보일 개수 — 나머지는 '더 보기'로 펼친다 */ first?: number; value: string; onChange: (v: string) => void; options: { value: string; label: string; count?: number; /** 고른 조건 칩에 적을 이름 — 버튼 글자만으로 뜻이 모자랄 때 */ name?: string }[] };
const nameOf = (f: PhoneFilter) => { const o = f.options.find((x) => x.value === f.value); return o?.name ?? o?.label ?? f.value; };

const ICON = "relative grid size-11 shrink-0 place-content-center rounded-[10px] active:bg-muted [&_svg]:size-[22px]";

export function PhoneListHead({
  query,
  onQuery,
  placeholder,
  filters = [],
  shown,
  extra,
}: {
  query: string;
  onQuery: (q: string) => void;
  placeholder: string;
  filters?: PhoneFilter[];
  /** 지금 조건으로 보이는 건수 */
  shown: number;
  extra?: React.ReactNode;
}) {
  const { items, value, onChange } = React.useContext(PhoneKindContext);
  const [searching, setSearching] = React.useState(false);
  const [sheet, setSheet] = React.useState(false);
  const now = items.find((x) => x.key === value);
  const on = filters.filter((f) => f.value);
  const closeSearch = () => {
    onQuery("");
    setSearching(false);
  };

  return (
    <div className="no-print -mt-2 md:hidden">
      {searching ? (
        <div className="flex h-12 items-center gap-1">
          <label className="flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-field bg-background px-3 text-muted-foreground focus-within:border-ring">
            <Search className="size-[18px] shrink-0" />
            <input
              type="search"
              autoFocus
              value={query}
              onChange={(e) => onQuery(e.target.value)}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              placeholder={placeholder}
              aria-label={placeholder}
              className="w-full min-w-0 bg-transparent text-base text-foreground outline-none [&::-webkit-search-cancel-button]:hidden"
            />
          </label>
          <button type="button" className={cn(ICON, "-mr-2.5")} onClick={closeSearch} aria-label="검색 닫기"><X /></button>
        </div>
      ) : (
        <div className="flex h-12 items-center">
          <div className="min-w-0 flex-1">
            <Popup
              label={`평가 종류 바꾸기, 지금 ${now?.label ?? ""}`}
              className="right-auto left-0"
              triggerClassName="flex h-12 max-w-full items-center gap-1.5"
              trigger={
                <>
                  <b className="truncate text-xl font-extrabold">{now?.label}</b>
                  {now?.count !== undefined && <span className="font-bold text-muted-foreground tabular-nums">{now.count}</span>}
                  <ChevronDown className="size-5 shrink-0" />
                </>
              }
            >
              {(close) =>
                items.map((x) => (
                  <button
                    key={x.key}
                    type="button"
                    aria-current={x.key === value || undefined}
                    onClick={() => {
                      close();
                      if (x.key !== value) onChange(x.key);
                    }}
                    className={cn("flex h-12 w-full items-center rounded-[10px] px-3.5 text-base font-bold active:bg-muted", x.key === value && "bg-accent text-accent-foreground")}
                  >
                    <span className="flex-1 text-left">{x.label}</span>
                    <span className="font-medium tabular-nums">{x.count}</span>
                  </button>
                ))
              }
            </Popup>
          </div>
          <div className="-mr-2.5 flex">
            {extra}
            <button type="button" className={ICON} onClick={() => setSearching(true)} aria-label="검색"><Search /></button>
            {filters.length > 0 && (
              <button type="button" className={ICON} onClick={() => setSheet(true)} aria-label={`골라 보기: ${filters.map((f) => f.label).join(", ")}`}>
                <ListFilter />
                {on.length > 0 && <span aria-hidden className="absolute top-2 right-2 size-2.5 rounded-full bg-[#00a875] ring-2 ring-page" />}
              </button>
            )}
          </div>
        </div>
      )}

      {(on.length > 0 || query.trim()) && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <FilterChips filters={on} shown={shown} />
        </div>
      )}

      {sheet && <FilterSheet filters={filters} shown={shown} onClose={() => setSheet(false)} />}
    </div>
  );
}

/** 고른 조건 — 누르면 그 조건만 지운다 */
function FilterChips({ filters, shown }: { filters: PhoneFilter[]; shown: number }) {
  return (
    <>
      {filters.map((f) => (
        <button key={f.label} type="button" onClick={() => f.onChange("")} aria-label={`${nameOf(f)} 조건 지우기`} className="flex h-10 items-center gap-1 rounded-full bg-ink pr-2.5 pl-3.5 text-sm font-bold text-white">
          {nameOf(f)}
          <X className="size-4" />
        </button>
      ))}
      <span className="px-1 text-sm text-muted-foreground tabular-nums">{shown}건 보는 중</span>
    </>
  );
}

function FilterGroup({ f }: { f: PhoneFilter }) {
  const [all, setAll] = React.useState(false);
  const cut = f.first && !all && f.options.length > f.first + 1 ? f.first : f.options.length;
  // 접힌 쪽에서 고른 것은 접어도 계속 보인다
  const seen = f.options.filter((o, i) => i < cut || o.value === f.value);
  return (
    <div role="group" aria-label={f.label} className="space-y-2">
      <b className="block text-sm text-muted-foreground">{f.label}</b>
      <div className="flex flex-wrap gap-1.5">
        {[{ value: "", label: "전체" } as PhoneFilter["options"][number], ...seen].map((o) => (
          <button
            key={o.value}
            type="button"
            aria-pressed={f.value === o.value}
            onClick={() => f.onChange(o.value)}
            className={cn("flex h-11 items-center gap-1 rounded-full border px-3.5 text-sm font-bold md:h-10", f.value === o.value ? "border-ink bg-ink text-white" : "border-field bg-background hover:bg-muted", f.value !== o.value && o.count === 0 && "border-border text-muted-foreground")}
          >
            {f.value === o.value && <Check className="size-4" />}
            {o.label}
            {o.count !== undefined && <span className="tabular-nums opacity-80">{o.count}</span>}
          </button>
        ))}
        {seen.length < f.options.length && (
          <button type="button" onClick={() => setAll(true)} className="flex h-11 items-center gap-1 rounded-full border border-field bg-background px-3.5 text-sm font-bold hover:bg-muted md:h-10">
            {f.options.length - seen.length}가지 더 보기<ChevronDown className="size-4" />
          </button>
        )}
      </div>
    </div>
  );
}

/** 조건 버튼과 아래 두 단추 — 휴대폰 창과 PC·태블릿 창이 함께 쓴다 */
function FilterBody({ filters, shown, onClose }: { filters: PhoneFilter[]; shown: number; onClose: () => void }) {
  return (
    <>
      {filters.map((f) => <FilterGroup key={f.label} f={f} />)}
      <div className="flex gap-2 pt-1">
        <Button variant="outline" size="lg" className="w-28" disabled={filters.every((f) => !f.value)} onClick={() => filters.forEach((f) => f.onChange(""))}>처음으로</Button>
        <Button size="lg" className="flex-1" onClick={onClose}>{shown}건 보기</Button>
      </div>
    </>
  );
}

/** PC·태블릿의 '골라 보기' 단추(2026-12-30, 시안 1안) — 드롭다운을 늘어놓지 않고 휴대폰과 같은 창을 연다 */
export function FilterButton({ filters, shown }: { filters: PhoneFilter[]; shown: number }) {
  const on = filters.some((f) => f.value);
  return (
    <Popup
      label="골라 보기"
      className="right-auto left-0 max-h-[calc(100dvh-210px)] w-[420px] overflow-y-auto p-0"
      triggerClassName={cn("relative flex h-10 items-center gap-1.5 rounded-xl border bg-background px-3 text-sm font-bold whitespace-nowrap hover:bg-muted", on ? "border-ink" : "border-field")}
      trigger={<><ListFilter className="size-[18px]" />골라 보기{on && <span aria-hidden className="absolute -top-1 -right-1 size-3 rounded-full bg-[#00a875] ring-2 ring-page" />}</>}
    >
      {(close) => <div role="group" aria-label="골라 보기 조건" className="space-y-3.5 p-4"><FilterBody filters={filters} shown={shown} onClose={close} /></div>}
    </Popup>
  );
}
/** 고른 조건이 있을 때만 단추 아래에 보인다 */
export function FilterPicked({ filters, shown, className }: { filters: PhoneFilter[]; shown: number; className?: string }) {
  const on = filters.filter((f) => f.value);
  return on.length ? <div className={cn("flex flex-wrap items-center gap-1.5", className)}><FilterChips filters={on} shown={shown} /></div> : null;
}

function FilterSheet({ filters, shown, onClose }: { filters: PhoneFilter[]; shown: number; onClose: () => void }) {
  React.useEffect(() => {
    const key = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [onClose]);
  return (
    <div className="fixed inset-0 z-50 m-0! bg-black/40" onClick={onClose}>
      <div role="dialog" aria-modal="true" aria-label="골라 보기" onClick={(e) => e.stopPropagation()} className="absolute inset-x-0 bottom-0 max-h-[85dvh] space-y-4 overflow-y-auto rounded-t-[20px] bg-background px-4 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
        <div className="flex items-center">
          <b className="flex-1 text-lg font-extrabold">골라 보기</b>
          <button type="button" className={cn(ICON, "-mr-2.5")} onClick={onClose} aria-label="닫기"><X /></button>
        </div>
        <FilterBody filters={filters} shown={shown} onClose={onClose} />
      </div>
    </div>
  );
}

/** 휴대폰 오른쪽 아래 '+' — 권한이 없으면 그리지 않는다. 목록 끝이 가려지지 않게 자리도 비워 둔다 */
export function NewFab({ label, onClick, disabled }: { label: string; onClick: () => void; disabled?: boolean }) {
  if (disabled) return null;
  return (
    <div className="no-print h-14 md:hidden">
      <button
        type="button"
        aria-label={label}
        onClick={onClick}
        className="fixed right-4 bottom-[calc(69px+env(safe-area-inset-bottom))] z-20 grid size-14 place-content-center rounded-full bg-primary text-primary-foreground shadow-[0_4px_14px_rgba(0,40,28,.28)] active:brightness-95"
      >
        <Plus className="size-7" strokeWidth={2.5} />
      </button>
    </div>
  );
}
