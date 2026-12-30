/** 서명을 받을 수 없는 사람 정리(2026-12-30, 시안 1안) — 여러 명을 골라 사유를 한 번만 적는다. 관리자에게만 보인다. */
import * as React from "react";
import { Check, ChevronRight } from "lucide-react";
import { Button, Dialog, DialogFooter, DialogHeader, DialogTitle, Input } from "@/components/ui";
import { NO_ROSTER, NO_SIGN_MAX, NO_SIGN_REASONS, noSignDay, noSignList, noSignSlots } from "@/lib/noSign";
import type { JobAssessment } from "@/lib/jobAssessment";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";

const OWN = "직접 입력";

/** 정리할 사람이 있거나 이미 정리한 사람이 있고, 관리자일 때만 여는 단추를 보인다 */
export function useNoSign(job: JobAssessment) {
  const { identity } = useStore();
  const [open, setOpen] = React.useState(false);
  const can = identity.role === "admin" && noSignSlots(job).some((s) => !s.signed);
  return { can, open, show: () => setOpen(true), hide: () => setOpen(false) };
}

export function NoSignLink({ onClick, className }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn("no-print flex min-h-12 w-full items-center justify-between gap-2 border-t text-left text-sm font-bold outline-none focus-visible:ring-2 focus-visible:ring-ring", className)}>
      서명을 받을 수 없는 사람 정리<ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

export function NoSignDialog({ job, open, onClose }: { job: JobAssessment; open: boolean; onClose: () => void }) {
  return (
    <Dialog open={open} onClose={onClose} className="max-h-[92dvh] max-w-md overflow-y-auto">
      <Body job={job} onClose={onClose} />
    </Dialog>
  );
}

function Body({ job, onClose }: { job: JobAssessment; onClose: () => void }) {
  const { noSignJobAssessment } = useStore();
  const done = noSignList(job);
  const left = noSignSlots(job).filter((s) => !s.signed && !done.some((d) => d.target === s.target));
  // 계정이 없는 외부 작업자만 미리 골라 둔다 — 우리 직원은 본인이 서명할 수 있다
  const [off, setOff] = React.useState<Record<string, boolean>>({});
  const isOn = (s: (typeof left)[number]) => off[s.target] ?? (s.sec === "external" || (s.target === NO_ROSTER && left.length === 1));
  const [chip, setChip] = React.useState("");
  const [text, setText] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const picked = left.filter(isOn);
  const reason = chip === OWN ? text.trim() : chip && [chip, text.trim()].filter(Boolean).join(", ");
  const run = async (targets: string[], why: string | null) => {
    setBusy(true);
    try {
      await noSignJobAssessment(job.id, targets, why);
      if (why) onClose();
    } catch (e) {
      alert(e instanceof Error ? e.message : "저장하지 못했습니다. 다시 시도해 주세요.");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <DialogHeader><DialogTitle>서명 없음으로 정리</DialogTitle></DialogHeader>
      {left.length > 0 && (
        <div className="space-y-4">
          <div role="group" aria-label="정리할 사람" className="divide-y">
            {left.map((s) => (
              <label key={s.target} className="flex min-h-12 cursor-pointer items-center gap-3 py-1.5">
                <input type="checkbox" className="peer sr-only" checked={isOn(s)} onChange={(e) => setOff((o) => ({ ...o, [s.target]: e.target.checked }))} />
                <span aria-hidden className={cn("grid size-[22px] shrink-0 place-content-center rounded-md border-2 peer-focus-visible:ring-3 peer-focus-visible:ring-ring/50", isOn(s) ? "border-[#00a875] bg-[#00a875] text-white" : "border-[#8d999f]")}>{isOn(s) && <Check className="size-4" />}</span>
                <b className="min-w-0 flex-1 text-[15px] break-keep wrap-anywhere">{s.name || "이름 없음"}</b>
                <span className="max-w-[50%] text-right text-[13px] break-keep text-muted-foreground">{s.role}</span>
              </label>
            ))}
          </div>
          <div role="group" aria-label="사유" className="space-y-2">
            <b className="block text-sm text-muted-foreground">사유</b>
            <div className="flex flex-wrap gap-1.5">
              {[...NO_SIGN_REASONS, OWN].map((r) => (
                <button key={r} type="button" aria-pressed={chip === r} onClick={() => setChip(r)} className={cn("flex h-11 items-center gap-1 rounded-full border px-3.5 text-sm font-bold md:h-10", chip === r ? "border-ink bg-ink text-white" : "border-field bg-background hover:bg-muted")}>
                  {chip === r && <Check className="size-4" />}{r}
                </button>
              ))}
            </div>
          </div>
          <label className="block space-y-2">
            <b className="block text-sm text-muted-foreground">{chip === OWN ? "사유 입력" : "덧붙일 말 (선택)"}</b>
            <Input value={text} maxLength={60} onChange={(e) => setText(e.target.value)} placeholder="예: 업체에 연락했으나 받지 못함" />
          </label>
          <p className="text-[13px] leading-relaxed break-keep text-muted-foreground">서명한 것으로 바뀌지 않습니다. 이름은 명단에 그대로 남고, 나중에 본인이 서명할 수 있습니다. 평가자와 승인자는 본인이 서명해야 합니다.</p>
        </div>
      )}
      {done.length > 0 && (
        <section aria-label="정리한 사람" className={cn(left.length > 0 && "border-t pt-3")}>
          <b className="block text-sm text-muted-foreground">정리한 사람</b>
          <ul className="divide-y">
            {done.map((s) => (
              <li key={s.target} className="flex min-h-14 items-center gap-3 py-1.5">
                <span className="min-w-0 flex-1">
                  <b className="block text-[15px] break-keep wrap-anywhere">{s.name || "이름 없음"}</b>
                  <span className="block text-[13px] break-keep wrap-anywhere text-muted-foreground">{s.why.reason} · {s.why.by} · {noSignDay(s.why.at)}</span>
                </span>
                <Button variant="outline" size="sm" className="h-10" disabled={busy} aria-label={`${s.name || "이름 없음"} 되돌리기`} onClick={() => void run([s.target], null)}>되돌리기</Button>
              </li>
            ))}
          </ul>
        </section>
      )}
      <DialogFooter className="flex-row">
        <Button variant="outline" size="lg" className="w-28" onClick={onClose}>{left.length ? "취소" : "닫기"}</Button>
        {left.length > 0 && <Button size="lg" className="flex-1" disabled={busy || !picked.length || !reason || reason.length > NO_SIGN_MAX} onClick={() => void run(picked.map((s) => s.target), reason)}>{!picked.length ? "사람을 골라 주세요" : !reason ? "사유를 골라 주세요" : picked.every((s) => s.target === NO_ROSTER) ? "정리" : `${picked.filter((s) => s.target !== NO_ROSTER).length}건 정리`}</Button>}
      </DialogFooter>
    </>
  );
}
