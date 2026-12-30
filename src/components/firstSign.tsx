/**
 * 첫 로그인 서명 등록(2026-12-30, 시안 1안) — 저장된 서명이 없는 사람에게 한 번만 띄운다.
 * 저장하거나 '나중에'를 누르면 서버가 이름으로 기억한다. PC에서는 그릴 수 없으므로 휴대폰 접속 QR을 보여 주고,
 * 이 안내는 '한 번'으로 세지 않는다(그 PC에서만 다시 뜨지 않는다).
 */
import * as React from "react";
import { Button, Dialog, DialogTitle } from "@/components/ui";
import { SignatureCanvas, isPcSign, signatureDataUrl } from "@/components/signature";
import { saveMySign, skipMySign, useMySign } from "@/lib/mySign";
import { cn } from "@/lib/utils";

const pcKey = (name: string) => `ras-first-sign-pc:${name}`;
let pcClosed = false; // 저장이 막힌 브라우저에서도 화면을 옮길 때마다 다시 뜨지 않게
const pcSeen = (name: string) => { if (pcClosed) return true; try { return !!localStorage.getItem(pcKey(name)); } catch { return false; } };

export function FirstSign({ ready }: { ready: boolean }) {
  const { name, ask } = useMySign();
  const [open, setOpen] = React.useState(false);
  const [saved, setSaved] = React.useState(false);
  const pc = isPcSign();
  // 한 번 뜬 창은 답할 때까지 그대로 둔다 — 그리는 중에 화면이 바뀌어도 닫히지 않게
  React.useEffect(() => { if (ask && ready && !(pc && pcSeen(name))) setOpen(true); }, [ask, ready, pc, name]);
  React.useEffect(() => {
    if (!saved) return;
    const t = setTimeout(() => setSaved(false), 4000);
    return () => clearTimeout(t);
  }, [saved]);
  const later = () => { skipMySign(); setOpen(false); };
  const closePc = () => { pcClosed = true; try { localStorage.setItem(pcKey(name), "1"); } catch { /* 저장이 막힌 브라우저 — 다음에 들어올 때 다시 보일 뿐이다 */ } setOpen(false); };
  return (
    <>
      <Dialog keepOpen open={open && ask} onClose={pc ? closePc : later} className="no-callout max-h-[96dvh] gap-0 sm:max-w-lg [&>button:first-child]:hidden">
        <DialogTitle className="text-xl font-extrabold break-keep">{name} 님, 서명을 등록해 주세요</DialogTitle>
        {pc ? (
          <>
            <p className="mt-1.5 text-[15px] leading-relaxed break-keep text-muted-foreground">서명은 휴대폰이나 태블릿에서 그립니다. 휴대폰으로 찍고 같은 이름으로 로그인하면 바로 그릴 수 있습니다.</p>
            <div className="mt-4 flex items-center gap-5">
              <img src="/ras-qr.svg" alt="RAS 접속 QR코드" className="size-36 shrink-0 rounded-xl border bg-white p-2" />
              <p className="text-[15px] leading-relaxed break-keep text-muted-foreground">저장하면 PC에서도 같은 서명을 버튼으로 쓸 수 있습니다.</p>
            </div>
            <Button size="lg" className="mt-5 w-full" onClick={closePc}>닫기</Button>
          </>
        ) : <Draw onLater={later} onSaved={() => { setOpen(false); setSaved(true); }} />}
      </Dialog>
      {saved && (
        <div role="status" className="no-print fixed inset-x-4 bottom-[calc(84px+env(safe-area-inset-bottom))] z-50 mx-auto max-w-md rounded-2xl bg-ink px-4 py-3 text-[15px] font-bold text-white shadow-lg md:bottom-6">
          서명을 저장했습니다<span className="block text-[13px] font-normal opacity-85">이제 서명할 때 다시 그리지 않아도 됩니다.</span>
        </div>
      )}
    </>
  );
}

function Draw({ onLater, onSaved }: { onLater: () => void; onSaved: () => void }) {
  const canvas = React.useRef<HTMLCanvasElement | null>(null);
  const [drawn, setDrawn] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const clear = () => {
    const c = canvas.current;
    c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
    setDrawn(false);
  };
  const save = async () => {
    if (!canvas.current) return;
    setBusy(true);
    try {
      await saveMySign(signatureDataUrl(canvas.current));
      onSaved();
    } catch (e) {
      alert(`서명을 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <p className="mt-1.5 text-[15px] leading-relaxed break-keep text-muted-foreground">한 번만 그려 두면 다음부터는 버튼만 눌러 서명할 수 있습니다.</p>
      <div className="relative mx-auto mt-3.5 w-full max-w-[calc((96dvh-200px)*2)]" onPointerDown={() => setDrawn(true)}>
        <SignatureCanvas onReady={(c) => { canvas.current = c; }} />
        <span aria-hidden className="pointer-events-none absolute inset-x-7 bottom-[24%] border-t-[1.5px] border-dashed border-[#b9c2c6]" />
        {!drawn && <span className="pointer-events-none absolute inset-0 grid place-content-center text-[15px] text-muted-foreground">여기에 서명해 주세요</span>}
      </div>
      <div className="mt-1 flex min-h-11 items-center justify-between text-[13px] text-muted-foreground">
        본인 서명만 등록해 주세요
        <button type="button" onClick={clear} disabled={busy} className={cn("min-h-11 px-1 text-sm font-bold text-foreground", !drawn && "invisible")}>다시 그리기</button>
      </div>
      <div className="mt-1 flex gap-2">
        <Button size="lg" variant="outline" className="w-28" disabled={busy} onClick={onLater}>나중에</Button>
        <Button size="lg" className="flex-1" disabled={busy || !drawn} onClick={() => void save()}>{busy ? "저장 중…" : "저장"}</Button>
      </div>
    </>
  );
}
