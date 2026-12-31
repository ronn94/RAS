/** 직원 명단 — 휴대폰(2026-12-31, 시안 1안). 명단은 한 사람 한 줄로 보기만 하고, 이름을 누르면 아래 창에서 소속·역할을 고친다 */
import * as React from "react";
import { Check, ChevronRight, Search, X } from "lucide-react";
import { PhoneHeadActions } from "@/components/pageHead";
import { staffEdit, type StaffPart } from "@/components/settingsEditors";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils";

const NONE = "소속 없음";
const ROLES = [
  { key: "supervisors", label: "관리감독자", hint: "TBM 리더로 고를 수 있습니다", tag: "bg-[#e3e9ec] text-ink" },
  { key: "approvers", label: "승인자", hint: "작업평가 승인과 인쇄물 결재란에 나옵니다", tag: "bg-[#ddf5ea] text-[#0a6b4b]" },
] as const;

export function StaffPhone({ value, onChange }: { value: StaffPart; onChange: (v: StaffPart) => void }) {
  const { staff, staffTeams, roles } = value;
  const ed = staffEdit(value, onChange);
  const [query, setQuery] = React.useState("");
  const [picked, setPicked] = React.useState("");
  const [open, setOpen] = React.useState<string | null>(null);
  const [adding, setAdding] = React.useState(false);
  const teamOf = (n: string) => staffTeams[n] || NONE;
  const count = (t: string) => staff.filter((n) => teamOf(n) === t).length;
  const pills = [...ed.teams, NONE].filter(count);
  // 고른 소속에 남은 사람이 없으면 전체로 돌아간다
  const team = pills.includes(picked) ? picked : "";
  const q = query.replace(/\s/g, "");
  const list = [...staff].sort((a, b) => a.localeCompare(b, "ko")).filter((n) => (!team || teamOf(n) === team) && n.replace(/\s/g, "").includes(q));

  return (
    <div className="space-y-2.5">
      <PhoneHeadActions><Button variant="outline" onClick={() => setAdding(true)}>직원 추가</Button></PhoneHeadActions>
      {staff.length === 0 ? <p className="rounded-2xl border bg-card px-4 py-6 text-center text-sm text-muted-foreground">직원이 없습니다</p> : (
        <>
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-[18px] -translate-y-1/2 text-muted-foreground" />
            <Input type="search" aria-label="이름 찾기" placeholder="이름 찾기" className="bg-background pl-10" value={query} onChange={(e) => setQuery(e.target.value)} />
          </div>
          <div role="group" aria-label="소속" className="-mx-4 flex gap-1.5 overflow-x-auto px-4 [scrollbar-width:none]">
            {["", ...pills].map((t) => (
              <button key={t} type="button" aria-pressed={team === t} onClick={() => setPicked(t)}
                className={cn("h-11 shrink-0 rounded-full border px-3.5 text-sm font-bold whitespace-nowrap", team === t ? "border-ink bg-ink text-white" : "border-field bg-background")}>
                {t || "전체"} <span className="font-medium opacity-80">{t ? count(t) : staff.length}</span>
              </button>
            ))}
          </div>
          {ed.none.length > 0 && <p className="px-1 text-[13px] break-keep text-muted-foreground">{ed.none.join("와 ")}를 아무도 고르지 않아, 고르는 칸에 직원 전원이 나옵니다.</p>}
          {list.length === 0 ? <p className="rounded-2xl border bg-card px-4 py-6 text-center text-sm text-muted-foreground">찾는 직원이 없습니다</p> : (
            <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
              {list.map((n) => (
                <li key={n}>
                  <button type="button" onClick={() => setOpen(n)} className="flex min-h-12 w-full items-center gap-2 py-1.5 pr-2.5 pl-4 text-left active:bg-muted">
                    <b className="min-w-0 flex-1 truncate text-base">{n}</b>
                    {ROLES.filter((r) => roles[r.key].includes(n)).map((r) => <span key={r.key} className={cn("shrink-0 rounded-[7px] px-2 text-xs leading-6 font-bold", r.tag)}>{r.label}</span>)}
                    <span className={cn("min-w-[62px] shrink-0 text-right text-sm", staffTeams[n] ? "text-muted-foreground" : "font-bold text-[#9a4300]")}>{teamOf(n)}</span>
                    <ChevronRight className="size-[18px] shrink-0 text-muted-foreground" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
      {open && staff.includes(open) && (
        <Sheet title={open} onClose={() => setOpen(null)}>
          <TeamPick teams={ed.teams} value={staffTeams[open] ?? ""} onChange={(t) => ed.setTeam(open, t)} />
          <div className="space-y-2">
            <b className="block text-sm text-muted-foreground">역할</b>
            {ROLES.map((r) => {
              const on = roles[r.key].includes(open);
              return (
                <button key={r.key} type="button" role="checkbox" aria-checked={on} onClick={() => ed.toggleRole(r.key, open)} className="flex min-h-14 w-full items-center gap-3 rounded-xl bg-muted/60 px-3.5 py-2 text-left">
                  <span className={cn("grid size-[22px] shrink-0 place-content-center rounded-md border-[1.5px]", on ? "border-primary bg-primary text-primary-foreground" : "border-[#aeb8bd] bg-background")}>{on && <Check className="size-4" strokeWidth={3} />}</span>
                  <span><b className="block text-[15px]">{r.label}</b><span className="block text-[13px] break-keep text-muted-foreground">{r.hint}</span></span>
                </button>
              );
            })}
          </div>
          <Button variant="outline" className="h-12 w-full border-[#e7b4b4] text-destructive" onClick={() => { ed.remove(open); setOpen(null); }}>명단에서 빼기</Button>
        </Sheet>
      )}
      {adding && <AddSheet ed={ed} staff={staff} team={team === NONE ? "" : team} onClose={() => setAdding(false)} />}
    </div>
  );
}

function AddSheet({ ed, staff, team: first, onClose }: { ed: ReturnType<typeof staffEdit>; staff: string[]; team: string; onClose: () => void }) {
  const [draft, setDraft] = React.useState("");
  const [team, setTeam] = React.useState(first);
  // 쉼표로 여러 명을 한꺼번에 넣을 수 있다
  const names = [...new Set(draft.split(",").map((n) => n.trim()).filter(Boolean))];
  const fresh = names.filter((n) => !staff.includes(n));
  return (
    <Sheet title="직원 추가" onClose={onClose}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); if (fresh.length) { ed.add(fresh, team); onClose(); } }}>
        <TeamPick teams={ed.teams} value={team} onChange={setTeam} />
        <div className="space-y-2">
          <b className="block text-sm text-muted-foreground">이름</b>
          <Input aria-label="추가할 직원 이름" placeholder="여러 명은 쉼표로" enterKeyHint="done" autoComplete="off" value={draft} onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault(); }} />
          {names.length > fresh.length && <p role="status" className="text-[13px] text-destructive">이미 명단에 있습니다: {names.filter((n) => staff.includes(n)).join(", ")}</p>}
        </div>
        <Button type="submit" className="h-12 w-full" disabled={!fresh.length}>{fresh.length > 1 ? `${fresh.length}명 추가` : "추가"}</Button>
      </form>
    </Sheet>
  );
}

function TeamPick({ teams, value, onChange }: { teams: string[]; value: string; onChange: (t: string) => void }) {
  return (
    <div className="space-y-2">
      <b className="block text-sm text-muted-foreground">소속</b>
      <div role="group" aria-label="소속" className="grid grid-cols-3 gap-2">
        {[...teams, ""].map((t) => (
          <button key={t} type="button" aria-pressed={value === t} onClick={() => value !== t && onChange(t)}
            className={cn("min-h-12 rounded-xl border px-1 text-[15px] font-bold break-keep", value === t ? "border-ink bg-ink text-white" : "border-field bg-background")}>{t || NONE}</button>
        ))}
      </div>
    </div>
  );
}

function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  const [lift, setLift] = React.useState(0);
  React.useEffect(() => {
    const from = document.activeElement as HTMLElement | null, scroll = document.body.style.overflow;
    box.current?.focus();
    document.body.style.overflow = "hidden";
    const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    // 자판이 올라오면 창도 그만큼 올린다 — 이름 칸과 추가 단추가 자판에 가리지 않게
    const vv = window.visualViewport;
    const fit = () => vv && setLift(Math.max(0, Math.round(window.innerHeight - vv.height - vv.offsetTop)));
    document.addEventListener("keydown", key);
    vv?.addEventListener("resize", fit);
    vv?.addEventListener("scroll", fit);
    return () => {
      document.body.style.overflow = scroll;
      document.removeEventListener("keydown", key);
      vv?.removeEventListener("resize", fit);
      vv?.removeEventListener("scroll", fit);
      from?.focus?.({ preventScroll: true });
    };
  }, []);
  return (
    <div className="fixed inset-0 z-50 m-0! bg-black/40" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title} onClick={(e) => e.stopPropagation()} style={{ bottom: lift }}
        className="absolute inset-x-0 max-h-[85dvh] space-y-4 overflow-y-auto rounded-t-[20px] bg-background px-5 pt-3 pb-[calc(20px+env(safe-area-inset-bottom))] outline-none">
        <div className="flex items-center">
          <b className="min-w-0 flex-1 truncate text-xl font-extrabold">{title}</b>
          <button type="button" className="-mr-2.5 grid size-11 shrink-0 place-content-center rounded-xl active:bg-muted" onClick={onClose} aria-label="닫기"><X className="size-5" /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
