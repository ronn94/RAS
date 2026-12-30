/**
 * 일괄 서명(2026-12-30) — 설정의 직원 명단에서 '승인자'로 지정된 사람만 내 서명함에서 쓴다.
 * 고른 문서마다 내 이름 칸에만 서명한다. 한 건이 실패해도 나머지는 이어서 하고, 실패한 문서와 까닭을 알려 준다.
 */
import * as React from "react";
import { Check, Eraser } from "lucide-react";
import { Button, Checkbox, Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui";
import { SignatureCanvas, isPcSign, signatureDataUrl } from "@/components/signature";
import { findMySigns, slotText, type MySign } from "@/lib/mySigns";
import { useMySign } from "@/lib/mySign";
import type { JobAssessment } from "@/lib/jobAssessment";
import type { RoutineDoc } from "@/lib/routine";
import type { Training } from "@/lib/types";
import { nameKey } from "@/lib/signRule";
import { useStore } from "@/store";

export function useIsApprover(): boolean {
  const { identity, settings } = useStore();
  return !!identity.name && settings.roles.approvers.some((n) => nameKey(n) === nameKey(identity.name));
}

/** 한 번에 처리하는 문서 수 — 서로 다른 문서라 부딪히지 않는다 */
const LANES = 4;

export function BulkSignDialog({ items, onClose }: { items: MySign[]; onClose: () => void }) {
  const { identity, signJobAssessment, signRoutine, signTraining } = useStore();
  // 서명하는 동안 목록이 줄어들므로 연 때의 목록을 붙들어 둔다
  const [list] = React.useState(items);
  const [off, setOff] = React.useState<Set<string>>(new Set());
  const saved = useMySign().sign;
  const [draw, setDraw] = React.useState(false);
  const pad = draw || !saved;
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const [run, setRun] = React.useState<{ done: number; total: number } | null>(null);
  const [result, setResult] = React.useState<{ ok: number; failed: { x: MySign; why: string }[] } | null>(null);
  const [err, setErr] = React.useState("");
  const pc = isPcSign();
  const picked = list.filter((x) => !off.has(x.id));
  const kinds = [...new Set(list.map((x) => x.kind))];

  const toggle = (ids: string[], on: boolean) => setOff((p) => { const n = new Set(p); for (const id of ids) if (on) n.delete(id); else n.add(id); return n; });

  const signOne = async (x: MySign, image: string) => {
    let slots = x.slots;
    const did = new Set<string>();
    while (slots.length) {
      let doc: JobAssessment | RoutineDoc | Training | undefined;
      for (const s of slots) {
        doc = await (x.from === "job" ? signJobAssessment : x.from === "routine" ? signRoutine : signTraining)(x.id, s.target, image);
        did.add(s.target);
      }
      // 평가자이면서 승인자인 경우 — 평가자 서명이 들어가야 승인 칸이 열리므로 한 번 더 본다
      const next = x.from === "job" ? findMySigns(identity.name, { jobs: [doc as JobAssessment], routines: [], trainings: [] }, identity.role === "guest") : [];
      slots = (next[0]?.slots ?? []).filter((s) => !did.has(s.target));
    }
  };

  const start = async () => {
    setErr("");
    let image = saved;
    try {
      if (pad) image = signatureDataUrl(canvas.current!);
    } catch (e) {
      return setErr(e instanceof Error ? e.message : String(e));
    }
    const queue = [...picked], failed: { x: MySign; why: string }[] = [];
    let done = 0;
    setRun({ done, total: picked.length });
    const lane = async () => {
      for (let x = queue.shift(); x; x = queue.shift()) {
        try { await signOne(x, image); } catch (e) { failed.push({ x, why: e instanceof Error ? e.message : String(e) }); }
        setRun({ done: ++done, total: picked.length });
      }
    };
    await Promise.all(Array.from({ length: LANES }, lane));
    setResult({ ok: picked.length - failed.length, failed });
    setRun(null);
  };

  if (result)
    return (
      <Dialog open onClose={onClose} className="max-w-lg">
        <DialogHeader><DialogTitle>일괄 서명</DialogTitle></DialogHeader>
        <p className="flex items-center gap-2 text-lg font-bold"><span className="grid size-8 place-content-center rounded-full bg-primary text-primary-foreground"><Check className="size-5" /></span>{result.ok}건에 서명했습니다</p>
        {result.failed.length > 0 && (
          <div role="alert" className="max-h-[40vh] space-y-2 overflow-auto rounded-xl border border-destructive/40 p-3 text-[15px]">
            <b className="text-destructive">{result.failed.length}건은 서명하지 못했습니다</b>
            {result.failed.map(({ x, why }) => <p key={x.id} className="break-keep"><b>{x.title}</b><span className="block text-sm text-muted-foreground">{why}</span></p>)}
          </div>
        )}
        <DialogFooter><Button size="lg" onClick={onClose}>닫기</Button></DialogFooter>
      </Dialog>
    );

  return (
    <Dialog keepOpen open onClose={() => { if (!run) onClose(); }} className="no-callout max-h-[96vh] max-w-lg">
      <DialogHeader><DialogTitle>일괄 서명</DialogTitle></DialogHeader>
      <div className="flex items-center justify-between">
        <span className="text-[15px]"><b className="text-lg">{picked.length}건</b> 선택</span>
        <Button variant="outline" disabled={!!run} onClick={() => toggle(list.map((x) => x.id), picked.length < list.length)}>{picked.length < list.length ? "전체 선택" : "전체 해제"}</Button>
      </div>
      <div className="max-h-[42svh] min-h-24 overflow-y-auto overscroll-contain rounded-xl border">
        {kinds.map((k) => {
          const mine = list.filter((x) => x.kind === k), on = mine.filter((x) => !off.has(x.id)).length;
          return (
            <section key={k} aria-label={k}>
              <label className="sticky top-0 z-10 flex min-h-11 items-center gap-3 border-b bg-muted px-3 text-[15px] font-bold">
                <Checkbox disabled={!!run} checked={on === mine.length} onChange={(e) => toggle(mine.map((x) => x.id), e.target.checked)} />
                <span className="flex-1">{k}</span><span className="text-sm tabular-nums text-muted-foreground">{on} / {mine.length}</span>
              </label>
              {mine.map((x) => (
                <label key={x.id} className="flex min-h-14 items-center gap-3 border-b px-3 py-2" data-bulk={x.id}>
                  <Checkbox disabled={!!run} checked={!off.has(x.id)} onChange={(e) => toggle([x.id], e.target.checked)} />
                  <span className="min-w-0 flex-1">
                    <span className="line-clamp-2 text-[15px] leading-snug font-medium break-keep">{x.title}</span>
                    <span className="block text-sm text-muted-foreground">{[x.date.replaceAll("-", "."), slotText(x.slots)].filter(Boolean).join(" · ")}</span>
                  </span>
                </label>
              ))}
            </section>
          );
        })}
      </div>
      {pad ? <SignatureCanvas onReady={(c) => { canvas.current = c; }} /> : (
        <div className="flex items-center gap-3 rounded-xl border bg-white p-2.5"><img src={saved} alt="저장된 서명" className="h-14 max-w-40 object-contain" /><span className="text-sm text-muted-foreground">저장된 서명</span></div>
      )}
      {err && <p role="alert" className="text-sm font-bold text-destructive">{err}</p>}
      <DialogFooter>
        {pad
          ? <Button size="lg" variant="outline" disabled={!!run || pc} onClick={() => canvas.current?.getContext("2d")?.clearRect(0, 0, canvas.current.width, canvas.current.height)}><Eraser className="size-3.5" /> 지우기</Button>
          : <Button size="lg" variant="outline" disabled={!!run || pc} onClick={() => setDraw(true)}>직접 그리기</Button>}
        <Button size="lg" variant="outline" disabled={!!run} onClick={onClose}>닫기</Button>
        <Button size="lg" disabled={!!run || !picked.length || (pc && pad)} onClick={() => void start()}>{run ? `서명 중 ${run.done} / ${run.total}` : `${picked.length}건 서명하기`}</Button>
      </DialogFooter>
    </Dialog>
  );
}
