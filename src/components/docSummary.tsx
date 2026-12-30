/**
 * 휴대폰 문서 화면의 공용 부품(2026-12-30) — 작업평가 · TBM · 일일교육이 함께 쓴다.
 * 머리(제목 · 요약/원본 서식 고르기), 서명 카드(남은 사람 먼저, 끝난 사람은 접어 둠), 개요 카드, 아래 버튼 줄.
 */
import * as React from "react";
import { Check, ChevronDown, Lock, Minus, Printer } from "lucide-react";
import type { SignGuard } from "@/components/signGuard";
import { SignDialog, cannotOpen, type SignSlot } from "@/components/signablePreview";
import { usePhotoUrl } from "@/components/photo";
import { Segment } from "@/components/pageHead";
import { Button } from "@/components/ui";
import { printDoc } from "@/lib/printDoc";
import { cn } from "@/lib/utils";
import type { JobNoSign } from "@/lib/jobAssessment";
import { noSignDay } from "@/lib/noSign";

export type SummarySlot = SignSlot & { name: string; role: string; sign?: string; /** 서명 없음 사유 */ why?: JobNoSign };
export type SummaryTab = "summary" | "sheet";
export const SUMMARY_CARD = "rounded-2xl border bg-card px-4";

export const makeSlot = (target: string, role: string, name: string, sign?: string): SummarySlot => ({
  target, role, sign, sec: role, signed: !!sign, name: name.trim(), label: name.trim() || role,
});

export function PhoneDocHead({ title, meta, chip, locked, tab, onTab }: { title: string; meta: string; chip?: React.ReactNode; locked?: boolean; tab: SummaryTab; onTab: (v: SummaryTab) => void }) {
  return (
    <div className="no-print -mx-4 -mt-4 space-y-3 border-b bg-background px-4 py-4 md:hidden">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h1 className="text-xl leading-snug font-extrabold break-keep wrap-anywhere">{title}</h1>
          <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
            {meta}
            {chip}
            {locked && <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 font-bold"><Lock className="size-3.5" />잠김</span>}
          </p>
        </div>
        <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-11" onClick={() => printDoc()} aria-label="인쇄"><Printer className="size-5" /></Button>
      </div>
      <Segment label="보기" value={tab} onChange={onTab} items={[{ key: "summary", label: "요약" }, { key: "sheet", label: "원본 서식" }]} />
    </div>
  );
}

export function PhoneDocBar({ canEdit, onEdit, canSign, onSign }: { canEdit: boolean; onEdit: () => void; canSign: boolean; onSign: () => void }) {
  return (
    <div className="no-print phone-bar fixed inset-x-0 bottom-0 z-30 m-0! flex gap-2 border-t bg-background px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] md:hidden">
      <Button variant="outline" size="lg" className="w-28" disabled={!canEdit} onClick={onEdit}>수정</Button>
      <Button size="lg" className="flex-1" disabled={!canSign} onClick={onSign}>서명하기</Button>
    </div>
  );
}

export function SignCard({ slots, canSign, onSign, guard, roster, footer }: {
  slots: SummarySlot[];
  /** 외부 작업자 명단이 없는 문서에 남긴 사유 */
  roster?: JobNoSign;
  footer?: React.ReactNode;
  canSign: boolean;
  onSign: (target: string, image: string | null, name?: string) => Promise<void>;
  guard: SignGuard;
}) {
  const [open, setOpen] = React.useState<SummarySlot | null>(null);
  const [showDone, setShowDone] = React.useState(false);
  // 내 칸을 맨 위에 둔다
  const none = slots.filter((s) => !s.signed && s.why);
  const handled = [...new Set([...none.map((s) => s.why!), ...(roster ? [roster] : [])].map((w) => `${w.by} · ${noSignDay(w.at)} 처리`))];
  const left = slots.filter((s) => !s.signed && !s.why).sort((a, b) => Number(guard.mine(b.target)) - Number(guard.mine(a.target)));
  const done = slots.filter((s) => s.signed);
  const pick = (s: SummarySlot) => {
    if (!canSign) return alert("서명 권한이 없거나 잠긴 문서입니다.");
    if (!s.name) return alert(`${s.role} 이름이 비어 있습니다. '수정'에서 이름부터 적어 주세요.`);
    const why = cannotOpen(s, guard);
    if (why) return alert(why);
    setOpen(s);
  };
  return (
    <>
      <section className={cn(SUMMARY_CARD, "py-1")} aria-label="서명">
        <div className="flex items-center justify-between pt-3 pb-1">
          <h2 className="text-base font-extrabold">서명</h2>
          <span className={cn("font-extrabold tabular-nums", left.length ? "text-[#b04a00]" : "text-accent-foreground")}>
            {done.length} / {slots.length}{none.length > 0 && ` · 없음 ${none.length}`}
          </span>
        </div>
        {left.map((s) => <SignLine key={s.target} s={s} todo={canSign && !!s.name && !guard.refuse(s.target)} onPick={pick} />)}
        {none.map((s) => <SignLine key={s.target} s={s} todo={canSign && !!s.name && !guard.refuse(s.target)} onPick={pick} />)}
        {roster && <div className="flex min-h-14 items-center gap-3"><Dash /><span className="min-w-0 flex-1"><b className="block leading-snug">외부 작업자 명단</b><span className="block text-sm leading-snug break-keep wrap-anywhere text-muted-foreground">이름과 서명 없음 · {roster.reason}</span></span></div>}
        {handled.map((t) => <p key={t} className="pb-2 pl-9 text-[13px] text-muted-foreground">{t}</p>)}
        {done.length > 0 && (
          <button type="button" aria-expanded={showDone} onClick={() => setShowDone((v) => !v)} className={cn("flex min-h-13 w-full items-center gap-3 text-left", left.length + none.length + (roster ? 1 : 0) > 0 && "mt-1 border-t")}>
            <Dot on />
            <span className="flex-1 font-bold text-accent-foreground">서명 완료 {done.length}</span>
            <span className="text-sm text-muted-foreground">{showDone ? "접기" : "보기"}</span>
            <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", showDone && "rotate-180")} />
          </button>
        )}
        {showDone && done.map((s) => <SignLine key={s.target} s={s} todo={canSign && !!s.name && !guard.refuse(s.target)} onPick={pick} />)}
        {footer}
      </section>
      <SignDialog slot={open} guard={guard} onClose={() => setOpen(null)} onSign={onSign} />
    </>
  );
}

export function InfoCard({ title, info }: { title: string; info: [string, string][] }) {
  return (
    <section className={cn(SUMMARY_CARD, "py-4")} aria-label={title}>
      <h2 className="mb-2.5 text-base font-extrabold">{title}</h2>
      <dl className="grid grid-cols-[minmax(3.25rem,max-content)_minmax(0,1fr)] gap-x-3 gap-y-2 text-[15px]">
        {info.map(([k, v]) => (
          <React.Fragment key={k}>
            <dt className="text-muted-foreground">{k}</dt>
            <dd className="font-medium break-keep wrap-anywhere">{v || "-"}</dd>
          </React.Fragment>
        ))}
      </dl>
    </section>
  );
}

function Dot({ on }: { on?: boolean }) {
  return on ? (
    <span className="grid size-6 shrink-0 place-content-center rounded-full bg-[#00a875] text-white"><Check className="size-4" /></span>
  ) : (
    <span className="size-6 shrink-0 rounded-full border-2 border-[#8d999f]" />
  );
}

const Dash = () => <span aria-hidden className="grid size-6 shrink-0 place-content-center rounded-full bg-[#dde2e5] text-[#4f5b61]"><Minus className="size-4" /></span>;

function SignLine({ s, todo, onPick }: { s: SummarySlot; /** 지금 이 화면에서 서명할 수 있는 칸 */ todo: boolean; onPick: (s: SummarySlot) => void }) {
  const url = usePhotoUrl(s.sign);
  return (
    <button type="button" onClick={() => onPick(s)} className="flex min-h-14 w-full items-center gap-3 text-left">
      {s.why && !s.signed ? <Dash /> : <Dot on={s.signed} />}
      <span className="min-w-0 flex-1">
        <span className="block leading-snug font-bold break-keep wrap-anywhere">{s.name || "이름 없음"}</span>
        <span className="block text-sm leading-snug break-keep wrap-anywhere text-muted-foreground">{s.why && !s.signed ? `서명 없음 · ${s.why.reason}` : s.role}</span>
      </span>
      {s.signed ? url && <img src={url} alt="서명" className="h-8 w-16 shrink-0 object-contain" /> : s.why ? null : todo ? <span className="shrink-0 rounded-full bg-primary px-3 py-1.5 text-sm font-bold text-primary-foreground">서명</span> : <span className="shrink-0 text-sm font-medium text-muted-foreground">서명 전</span>}
    </button>
  );
}
