/**
 * 단계별 작성 화면의 공용 부품(2026-12-25) — 작업평가와 TBM이 같은 머리·필수 표시·진행선·직원 고르기를 쓴다.
 * 한쪽만 고쳐 모양이 어긋나지 않게 여기 한 곳에 둔다.
 */
import * as React from "react";
import { ArrowLeft, Check, ChevronRight, Ellipsis } from "lucide-react";
import { Button, Checkbox } from "@/components/ui";
import { Popup } from "@/components/shell";
import { JOB_TEAMS } from "@/lib/jobAssessment";
import { cn } from "@/lib/utils";

export const CARD = "rounded-2xl border bg-card p-4 md:p-[18px]";
export const LINK = "-my-1.5 ml-auto inline-flex min-h-9 items-center gap-1 text-sm font-bold whitespace-nowrap text-accent-foreground disabled:opacity-45";
const CHIP = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-[15px] whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 md:min-h-9 md:text-sm";
export const chip = (on: boolean) => cn(CHIP, on ? "border-[#00a875] bg-accent font-bold text-accent-foreground" : "border-field bg-background font-medium hover:bg-muted");
export const MENU_ROW = "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-muted disabled:opacity-45 [&_svg]:size-5";
export const toggleIn = (list: string[], value: string) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

/** 아직 비어 있는 필수 칸 — 이름 옆에 붙고, 채우면 사라진다. 줄 높이는 바꾸지 않는다 */
export const Need = () => <span className="-my-0.5 h-5 shrink-0 rounded-md bg-[#fde8e8] px-1.5 text-xs leading-5 font-bold text-[#b42318]">필수</span>;

export function Field({ label, need, note, action, children }: { label: string; need?: boolean; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="min-w-0 space-y-1.5">
      <div className="flex items-center gap-2 text-sm leading-snug">
        <span className="shrink-0 font-bold">{label}</span>
        {need && <Need />}
        {note && <span className="min-w-0 text-[13px] text-muted-foreground">{note}</span>}
        {action}
      </div>
      {children}
    </div>
  );
}

export function CheckLine({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className={cn("flex min-h-11 items-center gap-2.5 py-1 text-[15px] leading-snug break-keep md:min-h-8 md:text-sm", !disabled && "cursor-pointer")}>
      <Checkbox className="max-md:size-6" disabled={disabled} checked={checked} onChange={onChange} />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/** 켜고 끄는 단추 */
export function Toggle({ label, on, disabled, onChange }: { label: string; on: boolean; disabled?: boolean; onChange: (on: boolean) => void }) {
  return (
    <button type="button" role="switch" aria-checked={on} aria-label={label} disabled={disabled} onClick={() => onChange(!on)} className={cn("relative h-8 w-[52px] shrink-0 rounded-full transition-colors disabled:opacity-60", on ? "bg-[#00a875]" : "bg-[#aeb8bd]")}>
      <span className={cn("absolute top-[3px] left-[3px] size-[26px] rounded-full bg-white transition-transform", on && "translate-x-5")} />
    </button>
  );
}

/** 작성 화면 머리 — 휴대폰은 상단바 대신 제목·단계 줄(위에 붙음), PC는 한 줄 */
export function WriteHead({ title, steps, step, onStep, done, blanks, onBack, menu, actions }: {
  title: string;
  steps: readonly string[];
  /** 1부터 */
  step: number;
  onStep: (n: number) => void;
  done: (n: number) => boolean;
  /** 남은 빈칸 수 — 0이면 감춘다. 누르면 마지막 '확인' 단계로 간다 */
  blanks: number;
  onBack: () => void;
  /** 휴대폰 ⋯ 메뉴 */
  menu: (close: () => void) => React.ReactNode;
  /** PC 오른쪽 단추 */
  actions: React.ReactNode;
}) {
  return (
    <>
      <div className="no-print sticky top-0 z-30 -mx-4 -mt-4 border-b bg-background md:hidden">
        <div className="flex h-[52px] items-center pr-1.5 pl-1">
          <button type="button" className="grid size-11 place-content-center" onClick={onBack} aria-label="목록으로"><ArrowLeft className="size-[22px]" /></button>
          <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold">{title}</h1>
          <Popup label="더보기" className="w-52" triggerClassName="grid size-11 place-content-center rounded-[10px]" trigger={<Ellipsis className="size-5" />}>{menu}</Popup>
        </div>
        <div role="group" aria-label="작성 단계" className="flex gap-1.5 px-3 pb-2">
          {steps.map((s, i) => (
            <button key={s} type="button" aria-current={step === i + 1 ? "step" : undefined} onClick={() => onStep(i + 1)} className={cn("h-9 flex-1 border-b-4 text-[13px] whitespace-nowrap", step === i + 1 ? "border-ink font-extrabold" : done(i + 1) ? "border-[#00a875] font-medium text-accent-foreground" : "border-border font-medium text-muted-foreground")}>
              {s}
            </button>
          ))}
        </div>
      </div>
      <div className="no-print hidden flex-wrap items-center gap-x-3 gap-y-2 md:flex">
        <Button variant="ghost" size="icon" className="-ml-2" onClick={onBack} aria-label="목록으로"><ArrowLeft className="size-5" /></Button>
        <h1 className="max-w-[26rem] min-w-0 truncate text-xl font-extrabold" title={title}>{title}</h1>
        <div role="group" aria-label="작성 단계" className="flex rounded-xl bg-[#e3e8ea] p-1">
          {steps.map((s, i) => (
            <button key={s} type="button" aria-current={step === i + 1 ? "step" : undefined} onClick={() => onStep(i + 1)} className={cn("flex h-9 items-center gap-1.5 rounded-[9px] px-3.5 text-sm whitespace-nowrap", step === i + 1 ? "bg-background font-bold" : "font-medium text-muted-foreground hover:text-foreground")}>
              {done(i + 1) && <Check className="size-4 text-accent-foreground" aria-label="다 채움" />}
              {s}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {blanks > 0 && step !== steps.length && (
            <button type="button" onClick={() => onStep(steps.length)} className="rounded-full bg-[#fff0c7] px-3 py-1.5 text-[13px] font-bold text-[#7a4b00] hover:bg-[#ffe7a6]">빈칸 {blanks}개</button>
          )}
          {actions}
        </div>
      </div>
    </>
  );
}

/** 아래 버튼 줄 — 휴대폰은 화면 아래에 붙어 있다 */
export const WriteFoot = ({ children }: { children: React.ReactNode }) => (
  <div className="no-print phone-bar flex gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:m-0! max-md:border-t max-md:bg-background max-md:px-3.5 max-md:pt-2.5 max-md:pb-[calc(10px+env(safe-area-inset-bottom))] md:justify-end">{children}</div>
);

/** 진행선 — 다 채운 것은 초록, 빈칸이 있으면 주황 테두리. 휴대폰은 번호만, 태블릿·PC는 아래에 이름도 */
export function StepRail({ label, items, current, onOpen, children }: {
  label: string;
  /** end = 번호 대신 체크 표시(작업 종료), muted = 이름이 아직 없음 */
  items: { id: string; name: string; bad: boolean; end?: boolean; muted?: boolean }[];
  current?: string;
  onOpen: (id: string) => void;
  /** 오른쪽 추가 단추 */
  children?: React.ReactNode;
}) {
  const bar = React.useRef<HTMLDivElement>(null);
  // 줄이 넘치면 지금 쓰는 것이 보이게 옆으로 민다
  React.useEffect(() => {
    const el = bar.current, on = el?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.clientWidth / 2;
  }, [current, items.length]);
  return (
    <div className="flex items-start gap-1 md:gap-2">
      <div ref={bar} role="group" aria-label={label} className="no-scrollbar relative -my-1 min-w-0 flex-1 overflow-x-auto py-1 max-md:-ml-2">
        <ol className="flex">
          {items.map((r, i) => {
            const on = r.id === current;
            return (
              <li key={r.id} className="relative max-w-[150px] min-w-11 flex-1 md:min-w-24">
                {i < items.length - 1 && <span aria-hidden className={cn("absolute top-[21px] left-1/2 h-0.5 w-full", r.bad || items[i + 1].bad ? "bg-[#cbd2d6]" : "bg-[#00a875]")} />}
                <button type="button" aria-current={on} aria-label={`${r.end ? r.name : `${i + 1}번 ${r.name}`}${r.bad ? ", 빈칸 있음" : ""}`} title={r.name} onClick={() => onOpen(r.id)} className="group relative flex w-full flex-col items-center outline-none">
                  <span className="grid h-11 place-content-center">
                    <span className={cn("grid size-8 place-content-center rounded-full border-2 text-[15px] font-bold tabular-nums group-focus-visible:ring-4 group-focus-visible:ring-ring/50 md:size-9", on ? "border-ink bg-ink text-white ring-4 ring-[#d5dce0]" : r.bad ? "border-[#e08a00] bg-background text-[#7a4b00] group-hover:bg-[#fff8e1]" : "border-[#00a875] bg-[#00a875] text-white")}>
                      {r.end ? <Check className="size-4" /> : i + 1}
                    </span>
                  </span>
                  <span className={cn("line-clamp-2 min-h-9 px-1.5 text-center text-[13px] leading-[18px] break-keep wrap-anywhere max-md:hidden", on ? "font-bold" : "font-medium", r.muted && "text-muted-foreground")}>{r.name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {children}
    </div>
  );
}
export const RAIL_ADD = "grid size-11 shrink-0 place-content-center rounded-xl border border-dashed border-[#aeb8bd] bg-background hover:bg-muted";

/** 우리 직원 고르기 — 소속별로 묶는다 */
export function StaffPicker({ staff, teamOf, picked, leader, disabled, onToggle, onAll, onNone }: {
  staff: string[];
  teamOf: (n: string) => string;
  picked: Set<string>;
  /** 따로 서명하는 리더 — 명단에서는 고를 수 없다 */
  leader?: string;
  disabled?: boolean;
  onToggle: (name: string) => void;
  onAll: () => void;
  onNone: () => void;
}) {
  const can = staff.filter((n) => n !== leader);
  const count = can.filter((n) => picked.has(n)).length;
  const all = count === can.length;
  const teams = JOB_TEAMS as readonly string[];
  const groups = [...teams, ""].map((t) => ({ team: t, names: staff.filter((n) => (teams.includes(teamOf(n)) ? teamOf(n) === t : t === "")) })).filter((g) => g.names.length);
  return (
    <section className={cn(CARD, "space-y-3.5")}>
      <div className="flex items-center">
        <h2 className="text-base font-bold">우리 직원 {count}명</h2>
        {!disabled && can.length > 0 && <button type="button" className={LINK} onClick={all ? onNone : onAll}>{all ? "전체 해제" : "전체 선택"}</button>}
      </div>
      {!staff.length && <p className="text-sm text-muted-foreground">설정의 직원 명단이 비어 있습니다. 먼저 직원을 등록하면 여기서 고를 수 있습니다.</p>}
      {groups.map((g) => (
        <div key={g.team} className="space-y-1.5">
          <h3 className="text-[13px] font-bold text-muted-foreground">{g.team || "소속 미지정"}</h3>
          <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
            {g.names.map((n) => {
              const on = picked.has(n), lead = n === leader;
              return <button key={n} type="button" aria-pressed={on} disabled={disabled || lead} title={lead ? "리더로 따로 서명합니다" : undefined} onClick={() => onToggle(n)} className={cn(chip(on), "min-w-0 px-1.5")}>{on && <Check className="size-4 shrink-0" />}<span className="truncate">{n}</span>{lead && <span className="shrink-0 text-xs">리더</span>}</button>;
            })}
          </div>
        </div>
      ))}
    </section>
  );
}

/** '확인' 단계의 빈칸 한 줄 — 누르면 그 자리로 간다 */
export const BlankLine = ({ label, onClick }: { label: string; onClick: () => void }) => (
  <button type="button" onClick={onClick} className="flex min-h-11 w-full items-center gap-2 rounded-xl border bg-background px-3 text-left text-[15px] hover:bg-muted md:min-h-10 md:text-sm"><span className="min-w-0 flex-1">{label}</span><span className="text-[13px] text-muted-foreground">채우기</span><ChevronRight className="size-4" /></button>
);

/** '확인' 단계의 요약 숫자 셋 */
export const Totals = ({ items }: { items: { name: string; value: string; warn?: boolean }[] }) => (
  <dl className="grid grid-cols-3 text-center">
    {items.map((x) => (
      <div key={x.name} className="flex flex-col-reverse"><dt className="text-[13px] text-muted-foreground">{x.name}</dt><dd className={cn("text-xl font-extrabold tabular-nums", x.warn && "text-[#a91f1f]")}>{x.value}</dd></div>
    ))}
  </dl>
);

/** 서식 보기 — 화면 전체를 덮는다 */
export function SheetView({ title, zoom, onClose, children }: { title: string; zoom: number; onClose: () => void; children: React.ReactNode }) {
  return (
    <div role="dialog" aria-modal="true" aria-label="서식 보기" className="no-print fixed inset-0 z-50 m-0! flex flex-col bg-background">
      <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
        <b className="min-w-0 flex-1 truncate">{title}</b>
        <Button variant="outline" onClick={onClose}>닫기</Button>
      </div>
      <div className="fit-stage min-h-0">
        <div style={{ zoom }}>{children}</div>
      </div>
    </div>
  );
}
