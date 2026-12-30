import * as React from "react";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui";
import type { SignGuard } from "@/components/signGuard";
import { InlineSigner } from "@/components/signList";
import { clearSignFailed } from "@/components/signature";
import { cn } from "@/lib/utils";

export type SignSlot = { target: string; sec: string; label: string; signed: boolean; askName: boolean };

/** 이 칸의 서명 창을 열 수 없는 까닭 — 이미 받은 서명은 지울 수 있는 사람(본인·관리자)에게도 열린다 */
export function cannotOpen(s: SignSlot, guard: SignGuard, blocked?: (target: string) => string | null): string | null {
  if (s.signed) return guard.clear(s.target) && guard.refuse(s.target);
  return (s.askName ? null : guard.refuse(s.target)) ?? blocked?.(s.target) ?? null;
}

/**
 * 완성본 미리보기 + 문서 위 서명(2026-11-14).
 * - 서명 칸([data-sign])을 강조하고, 누르면 서명 창이 열려 그 자리에 서명한다.
 * - PC(1024px 이상)는 오른쪽에 '서명 현황'(구역별, 서명 완료 초록·미서명 빨강)을 둔다.
 * - blocked(target)가 글을 돌려주면 그 칸은 아직 서명할 수 없다(예: 승인자 — 다른 서명이 먼저).
 */
export function SignablePreview({
  children,
  canSign,
  onSign,
  blocked,
  guard,
  deps,
  sections,
  fit,
}: {
  children: React.ReactNode;
  canSign: boolean;
  /** name: '미정' 자리에서 받은 이름(있을 때만) — 저장하는 쪽이 이름을 먼저 채운 뒤 서명한다 */
  onSign: (target: string, image: string | null, name?: string) => Promise<void>;
  blocked?: (target: string) => string | null;
  /** 본인 칸에만 서명하게 하는 규칙 */
  guard: SignGuard;
  /** 문서 내용이 바뀌면 서명 현황을 다시 읽는다 */
  deps: unknown;
  /** 서명 현황에 늘 보일 구역(순서대로) — 칸이 0개면 '해당 없음'으로 표시 */
  sections?: string[];
  /** PC 2열 — 서식을 자리에 맞춰 줄인다. width: 폭에 맞춤(가로 서식), page: 한 장이 다 보이게(세로 서식) */
  fit?: "width" | "page";
}) {
  const ref = React.useRef<HTMLDivElement>(null);
  const [slots, setSlots] = React.useState<SignSlot[]>([]);
  const [open, setOpen] = React.useState<SignSlot | null>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const read = () =>
      setSlots(
        [...el.querySelectorAll<HTMLElement>("[data-sign]")].map((x) => ({
          target: x.dataset.sign!,
          sec: x.dataset.signSec || "",
          label: x.dataset.signLabel || "",
          signed: x.dataset.signed === "1",
          askName: x.dataset.signAskName === "1",
        })),
      );
    read();
    const mo = new MutationObserver(read);
    mo.observe(el, { subtree: true, attributes: true, attributeFilter: ["data-signed"], childList: true });
    return () => mo.disconnect();
  }, [deps]);

  const wrap = React.useRef<HTMLDivElement>(null);
  const [box, setBox] = React.useState({ k: 0.6, w: 0, h: 0, aside: false });
  React.useLayoutEffect(() => {
    const el = ref.current, page = el?.querySelector<HTMLElement>(".print-page");
    if (!fit || !el || !page || !wrap.current) return;
    const outer = wrap.current;
    const calc = () => {
      const W = page.offsetWidth, H = page.offsetHeight;
      if (!W || !outer.clientWidth) return;
      const aside = outer.clientWidth >= (fit === "width" ? 1040 : 680);
      // 스크롤 막대 자리(14)를 늘 빼 두어 폭이 흔들리지 않게 한다
      const kw = (outer.clientWidth - (aside ? 240 : 0) - 24 - 14) / W;
      const k = Math.min(1.4, kw, fit === "page" ? Math.max(0.7, (outer.clientHeight - 24) / H) : 9);
      setBox((b) => (b.k === k && b.w === W && b.h === H && b.aside === aside ? b : { k, w: W, h: H, aside }));
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(outer);
    ro.observe(page);
    return () => ro.disconnect();
  }, [fit]);

  const pick = (s: SignSlot) => {
    if (!canSign) return alert("서명 권한이 없거나 잠긴 문서입니다.");
    const why = cannotOpen(s, guard, blocked);
    if (why) return alert(why);
    setOpen(s);
  };
  const onCell = (e: React.MouseEvent) => {
    const cell = (e.target as HTMLElement).closest<HTMLElement>("[data-sign]");
    const s = cell && slots.find((x) => x.target === cell.dataset.sign);
    if (s) pick(s);
  };
  const secs: [string, SignSlot[]][] = (sections ?? []).map((n) => [n, []]);
  for (const s of slots) {
    const g = secs.find((x) => x[0] === s.sec);
    if (g) g[1].push(s);
    else secs.push([s.sec, [s]]);
  }
  const done = slots.filter((s) => s.signed).length;

  if (fit)
    return (
      <div ref={wrap} className="no-print flex min-h-0 flex-1">
        <div ref={ref} className={cn("fit-stage", canSign && "signable")} onClick={onCell}>
          <div style={{ width: box.w * box.k || undefined, height: box.h * box.k || undefined }}>
            <div style={{ transform: `scale(${box.k})` }}>{children}</div>
          </div>
        </div>
        {box.aside && (
          <aside className="scroll-slim flex w-60 shrink-0 flex-col gap-2 overflow-y-auto border-l p-4" aria-label="서명 현황">
            <div className="flex items-center justify-between font-extrabold">
              <span>서명</span>
              <span className={cn("text-sm tabular-nums", done === slots.length ? "text-accent-foreground" : "text-[#a34a00]")}>{done} / {slots.length}</span>
            </div>
            {!slots.length && <p className="text-sm text-muted-foreground">서명 칸이 없습니다.</p>}
            {[...slots.filter((s) => !s.signed), ...slots.filter((s) => s.signed)].map((s) => (
              <button key={s.target} type="button" onClick={() => pick(s)} className={cn("flex min-h-13 shrink-0 items-center gap-2.5 rounded-xl border px-3 py-1.5 text-left", s.signed ? "bg-background hover:bg-muted" : "border-[#f0b429] bg-[#fff8e1] hover:bg-[#ffefc2]")}>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-sm leading-snug">{s.label || "이름 없음"}</b>
                  <span className="block truncate text-xs text-muted-foreground">{s.sec}</span>
                </span>
                <b className={cn("shrink-0 text-[13px]", s.signed ? "text-accent-foreground" : "text-[#a34a00]")}>{s.signed ? "완료" : s.askName || !guard.refuse(s.target) ? "서명" : "서명 전"}</b>
              </button>
            ))}
          </aside>
        )}
        <SignDialog slot={open} guard={guard} onClose={() => setOpen(null)} onSign={onSign} />
      </div>
    );

  return (
    <div className="signable-split">
      <div
        ref={ref}
        className={cn("screen-preview rounded-2xl no-print", canSign && "signable")}
        onClick={onCell}
      >
        {children}
      </div>
      <aside className="sign-status no-print">
        <div className="flex items-center justify-between">
          <b className="text-sm">서명 현황</b>
          <span className={cn("rounded-full px-2.5 py-0.5 text-xs font-bold", done === slots.length && slots.length ? "bg-emerald-100 text-emerald-700" : "bg-red-100 text-red-700")}>
            {done} / {slots.length}
          </span>
        </div>
        <p className="mt-1 text-xs text-muted-foreground">
          <span className="mr-1 inline-block size-2.5 rounded-sm bg-emerald-500" />서명 완료 <span className="mx-1 inline-block size-2.5 rounded-sm bg-red-500" />미서명
          {canSign ? " · 본인 칸을 누르면 서명합니다" : ""}
        </p>
        {!slots.length && <p className="mt-3 text-xs text-muted-foreground">서명 칸이 없습니다.</p>}
        {secs.map(([sec, list]) => (
          <section key={sec} className="mt-3">
            <h4 className="mb-1.5 border-b pb-1 text-xs font-semibold text-muted-foreground">{sec}</h4>
            {list.length === 0 && <p className="rounded-xl bg-muted/50 px-3 py-2 text-xs text-muted-foreground">해당 없음</p>}
            <ul className="grid gap-1.5">
              {list.map((s) => (
                <li key={s.target}>
                  <button
                    type="button"
                    onClick={() => pick(s)}
                    className={cn(
                      "flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-2 text-left text-sm",
                      s.signed ? "border-emerald-300 bg-emerald-50 text-emerald-800" : "border-red-300 bg-red-50 font-semibold text-red-800",
                    )}
                  >
                    <span className="truncate">{s.label || "이름 없음"}</span>
                    <span className="shrink-0 text-xs font-bold">{s.signed ? "✓ 서명" : "미서명"}</span>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        ))}
      </aside>

      <SignDialog slot={open} guard={guard} onClose={() => setOpen(null)} onSign={onSign} />
    </div>
  );
}

/** 서명 창 — 완성본 미리보기와 휴대폰 요약본이 함께 쓴다 */
export function SignDialog({ slot, guard, onClose, onSign }: { slot: SignSlot | null; guard: SignGuard; onClose: () => void; onSign: (target: string, image: string | null, name?: string) => Promise<void> }) {
  const [askedName, setAskedName] = React.useState("");
  // 우리 직원의 미정 자리는 본인만 채울 수 있어 내 이름을 미리 적어 둔다
  React.useEffect(() => setAskedName(slot?.askName && !guard.external(slot.target) ? guard.me : ""), [slot]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <Dialog keepOpen open={!!slot} onClose={onClose} className="no-callout max-w-lg sm:max-w-[min(96vw,1600px)] max-h-[96vh]">
      <DialogHeader>
        <DialogTitle>{slot ? `${slot.label} 서명` : "서명"}</DialogTitle>
      </DialogHeader>
      {slot?.askName && (
        <label className="grid gap-1 text-sm">
          <span className="text-muted-foreground">'미정' 자리입니다. 서명할 사람의 이름을 적어 주세요.</span>
          <input className="h-11 rounded-xl border border-input bg-transparent px-3 md:h-9" value={askedName} onChange={(e) => setAskedName(e.target.value)} placeholder="이름" autoFocus />
        </label>
      )}
      {slot && (
        <InlineSigner
          locked={slot.askName ? null : guard.refuse(slot.target)}
          who={slot.askName ? askedName : slot.label}
          onCancel={onClose}
          onSave={async (dataUrl) => {
            if (slot.askName && !askedName.trim()) throw new Error("이름을 먼저 적어 주세요.");
            const why = slot.askName ? guard.refuse(slot.target, askedName.trim()) : null;
            if (why) throw new Error(why);
            await onSign(slot.target, dataUrl, slot.askName ? askedName.trim() : undefined);
            onClose();
          }}
          onClear={
            slot.signed && !guard.clear(slot.target)
              ? () => {
                  void onSign(slot.target, null).catch(clearSignFailed);
                  onClose();
                }
              : undefined
          }
        />
      )}
    </Dialog>
  );
}
