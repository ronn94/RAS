/**
 * 내 서명함(2026-12-30) — 작업허가서의 '내 서명함'과 같은 흐름.
 * 내 이름 칸이 비어 있는 문서만 모아 보고, 한 번 그린 서명으로 이어서 서명한다.
 */
import * as React from "react";
import { SignAlertToggle } from "@/components/signAlert";
import { Check, Eraser } from "lucide-react";
import { Button, Card, CardContent, Dialog, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui";
import { PageHead } from "@/components/pageHead";
import { SignatureCanvas, isPcSign, signatureDataUrl } from "@/components/signature";
import { findMySigns, slotText, type MySign } from "@/lib/mySigns";
import { useStore } from "@/store";
import { BulkSignDialog } from "@/components/bulkSign";
import { useMySign } from "@/lib/mySign";

export function useMySigns(): MySign[] {
  const { identity, jobAssessments, routines, trainings, canJobAssessment, canRoutine } = useStore();
  return React.useMemo(
    () => findMySigns(identity.name, { jobs: canJobAssessment ? jobAssessments : [], routines: canRoutine ? routines : [], trainings }, identity.role === "guest"),
    [identity, jobAssessments, routines, trainings, canJobAssessment, canRoutine],
  );
}

const shortDay = (d: string) => (d ? `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}` : "");
const kstToday = () => new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10);
const Day = ({ d }: { d: string }) => (d === kstToday() ? <span className="ml-auto text-sm font-bold text-destructive">오늘</span> : <span className="ml-auto text-sm text-muted-foreground">{shortDay(d)}</span>);
const Kind = ({ children }: { children: React.ReactNode }) => <span className="rounded-md bg-accent px-2 py-0.5 text-xs font-bold text-accent-foreground">{children}</span>;
const Slots = ({ x }: { x: MySign }) => (
  <p className="rounded-lg bg-[#FFF7B8] px-3 py-2 text-sm font-bold text-[#1E272D]"><span className="mr-2 font-medium text-[#5A5410]">내 서명 칸</span>{slotText(x.slots)}</p>
);

export function MySignsPage({ onOpen }: { onOpen: (x: MySign) => void }) {
  const { loading, identity } = useStore();
  const items = useMySigns();
  const [cur, setCur] = React.useState<string | null>(null);
  const [bulk, setBulk] = React.useState(false);
  const x = items.find((v) => v.id === cur);
  return (
    <div className="space-y-4">
      <PageHead desc={`${identity.name} 님 이름이 적혀 있고 아직 서명하지 않은 문서입니다.`} className="max-md:hidden" />
      <SignAlertToggle card />
      {!items.length ? (
        loading ? <p className="py-16 text-center text-sm text-muted-foreground">불러오는 중…</p> : (
          <div className="flex min-h-[50svh] flex-col items-center justify-center gap-2 text-center">
            <span className="mb-1 grid size-16 place-content-center rounded-full bg-primary text-primary-foreground"><Check className="size-8" /></span>
            <b className="text-xl">모두 서명했습니다</b>
            <p className="text-sm break-keep text-muted-foreground">{identity.name} 님 이름으로 서명할 문서가 생기면 여기에 나옵니다.</p>
          </div>
        )
      ) : (
        <>
          <div className="flex min-h-11 items-center justify-between gap-3">
            <p className="text-[15px] text-muted-foreground">서명할 문서 <b className="text-lg text-foreground">{items.length}건</b></p>
            {items.length > 1 && <Button size="lg" onClick={() => setBulk(true)}>일괄 서명</Button>}
          </div>
          <div className="grid gap-3 md:grid-cols-[repeat(auto-fill,minmax(320px,1fr))]">
            {items.map((v) => (
              <Card key={v.id} data-mysign={v.id}>
                <CardContent className="flex h-full flex-col gap-2.5">
                  <div className="flex items-center gap-2"><Kind>{v.kind}</Kind><Day d={v.date} /></div>
                  <div className="min-w-0">
                    <b className="line-clamp-2 text-base leading-snug break-keep">{v.title}</b>
                    <p className="truncate text-[13px] text-muted-foreground">{v.info.map(([, t]) => t).filter(Boolean).join(" · ")}</p>
                  </div>
                  <div className="mt-auto space-y-2.5">
                    <Slots x={v} />
                    <div className="flex gap-2">
                      <Button size="lg" variant="outline" className="flex-1" onClick={() => onOpen(v)}>내용 보기</Button>
                      <Button size="lg" className="flex-[1.4]" onClick={() => setCur(v.id)}>서명하기</Button>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        </>
      )}
      {bulk && <BulkSignDialog items={items} onClose={() => setBulk(false)} />}
      {x && (
        <SignDialog
          key={x.id}
          x={x}
          left={items.length}
          onOpen={() => onOpen(x)}
          onClose={() => setCur(null)}
          next={() => { const i = items.indexOf(x); return (items[i + 1] ?? items.find((v) => v !== x))?.id ?? null; }}
          go={setCur}
        />
      )}
    </div>
  );
}

/** 방금 그린 서명 — 이어서 서명하는 동안만 기억한다(새로고침하면 사라진다).
 *  태블릿 한 대를 여럿이 쓰므로 다른 이름으로 로그인하면 앞사람 서명을 버린다 */
let drawn = "";
let drawnBy = "";

function SignDialog({ x, left, onOpen, onClose, next, go }: { x: MySign; left: number; onOpen: () => void; onClose: () => void; next: () => string | null; go: (id: string | null) => void }) {
  const { identity, signJobAssessment, signRoutine, signTraining } = useStore();
  if (drawnBy !== identity.name) { drawn = ""; drawnBy = identity.name; }
  // 방금 그린 서명이 있으면 그것, 없으면 내 정보에 저장한 서명을 바로 쓴다
  const saved = useMySign().sign;
  const ready = drawn || saved;
  const [draw, setPad] = React.useState(false);
  const pad = draw || !ready;
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const pc = isPcSign();

  const save = async () => {
    setErr("");
    const to = next();
    try {
      const image = pad ? signatureDataUrl(canvas.current!) : ready;
      setBusy(true);
      const sign = x.from === "job" ? signJobAssessment : x.from === "routine" ? signRoutine : signTraining;
      // 칸마다 따로 저장한다 — 서버가 그 칸만 바꾸므로 다른 사람의 서명·내용을 덮어쓰지 않는다
      for (const s of x.slots) await sign(x.id, s.target, image);
      if (pad) drawn = image;
      go(to);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
      setBusy(false);
    }
  };

  return (
    <Dialog keepOpen open onClose={() => { if (!busy) onClose(); }} className="no-callout max-h-[96vh] max-w-lg">
      <DialogHeader>
        <div className="flex items-center gap-2 pr-8"><Kind>{x.kind}</Kind><span className="text-sm text-muted-foreground">남은 서명 {left}건</span></div>
        <DialogTitle>{x.title}</DialogTitle>
      </DialogHeader>
      <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-[15px]">
        {[["날짜", x.date] as [string, string], ...x.info].filter(([, v]) => v).map(([k, v]) => <React.Fragment key={k}><dt className="text-muted-foreground">{k}</dt><dd className="line-clamp-2">{v}</dd></React.Fragment>)}
      </dl>
      <Button variant="outline" disabled={busy} onClick={onOpen}>문서 내용 보기</Button>
      <Slots x={x} />
      {pad ? <SignatureCanvas onReady={(c) => { canvas.current = c; }} /> : (
        <div className="grid place-items-center gap-1 rounded-xl border p-3"><img src={ready} alt={drawn ? "방금 그린 서명" : "저장된 서명"} className="h-20 object-contain" /><small className="text-muted-foreground">{drawn ? "방금 그린 서명" : "저장된 서명"}</small></div>
      )}
      {err && <p role="alert" className="text-sm font-bold text-destructive">{err}</p>}
      <DialogFooter>
        {pad ? (
          <Button size="lg" variant="outline" disabled={busy || pc} onClick={() => canvas.current?.getContext("2d")?.clearRect(0, 0, canvas.current.width, canvas.current.height)}><Eraser className="size-3.5" /> 지우기</Button>
        ) : (
          <Button size="lg" variant="outline" disabled={busy || pc} onClick={() => setPad(true)}>{drawn ? "다시 그리기" : "직접 그리기"}</Button>
        )}
        <Button size="lg" variant="outline" disabled={busy} onClick={onClose}>닫기</Button>
        <Button size="lg" disabled={busy || (pc && pad)} onClick={() => void save()}>{busy ? "저장 중…" : left > 1 ? "서명 후 다음" : "서명하기"}</Button>
      </DialogFooter>
    </Dialog>
  );
}
