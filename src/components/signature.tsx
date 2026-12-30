/**
 * 손 서명 패드 — 아이패드·아이폰에서 손가락이나 펜으로 직접 서명한다.
 *
 * 서명은 결국 **사진과 같은 취급**이다: 캔버스를 PNG로 굳혀 R2에 올리고 id만 문서에 남긴다.
 * 그래서 백업·고아 사진 정리에서도 사진과 똑같이 세어 줘야 한다(빠뜨리면 서명이 지워진다).
 *
 * 배경은 투명하게 둔다 — 인쇄 서식의 칸 위에 그대로 얹히므로 흰 배경이 있으면
 * 표의 실선을 덮어 버린다.
 *
 * 좌표는 화면 크기가 아니라 캔버스 픽셀 기준이라, 기기 화소비(DPR)를 곱해 그린다.
 * 이렇게 안 하면 레티나 화면에서 선이 흐릿하게 뭉갠다.
 */
import * as React from "react";
import { Eraser, PenLine, Trash2 } from "lucide-react";
import { Button, Dialog, DialogFooter, DialogHeader, DialogTitle, Label } from "@/components/ui";
import { usePhotoUrl } from "@/components/photo";
import { deletePhoto, uploadPhoto } from "@/lib/db";
import { UseSavedSign } from "@/components/savedSign";
import { cn } from "@/lib/utils";

/** 그리는 칸 크기(논리 픽셀). 2026-10: 세로를 180→240(2:1)으로 늘려 아이폰에서도 서명할 자리를 넉넉히 줬다.
 *  아이폰 가로 화면(팝업 최대 높이 약 340px)에서도 스크롤 없이 들어가는 한도 안이다.
 *  칸이 커져도 저장할 때 획 둘레만 잘라내므로(trimSignature) 인쇄물의 서명 크기는 줄지 않는다. */
const W = 720;   // 2026-11-18 팝업을 키우면서 480×240 → 720×360(같은 2:1)
const H = 360;

/** 그리는 칸 자체. 저장 방식이 다른 화면(회의·교육 실시서의 참석자 서명)도 이걸 그대로 쓴다 */
export function SignatureCanvas({ onReady }: { onReady: (canvas: HTMLCanvasElement | null) => void }) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  /** 지금 획을 긋는 손가락(펜) 하나 — 손바닥이나 두 번째 손가락이 닿아도 획이 튀거나 끊기지 않는다 */
  const drawing = React.useRef<number | null>(null);
  const last = React.useRef<{ x: number; y: number } | null>(null);
  const ready = React.useRef(onReady);
  ready.current = onReady;

  // 준비는 칸이 열릴 때 **딱 한 번**만 한다. canvas.width를 다시 넣으면 그린 것이 모두 지워지는데,
  // onReady를 의존성에 넣어 두었더니 화면이 다시 그려질 때마다(로그인 남은 시간이 바뀌는 1초마다) 서명이 지워졌다(2026-12-29)
  React.useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = W * dpr;
    canvas.height = H * dpr;
    const ctx = canvas.getContext("2d");
    if (ctx) {
      ctx.scale(dpr, dpr);
      ctx.lineWidth = 3.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#111";
    }
    ready.current(canvas);
    return () => ready.current(null);
  }, []);

  /** 화면 좌표 → 캔버스 논리 좌표(W×H). 캔버스가 축소돼 보여도 그린 위치가 맞는다 */
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    return {
      x: ((e.clientX - rect.left) / rect.width) * W,
      y: ((e.clientY - rect.top) / rect.height) * H,
    };
  };
  const line = (canvas: HTMLCanvasElement, to: { x: number; y: number }) => {
    const ctx = canvas.getContext("2d");
    if (ctx && last.current) {
      ctx.beginPath();
      ctx.moveTo(last.current.x, last.current.y);
      ctx.lineTo(to.x, to.y);
      ctx.stroke();
    }
    last.current = to;
  };
  const end = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (drawing.current !== e.pointerId) return;
    drawing.current = null;
    last.current = null;
  };

  // PC(마우스만 있는 기기)에서는 서명을 막는다(2026-11-29) — 휴대폰·태블릿에서만 서명
  const [pcBlocked, setPcBlocked] = React.useState(false);
  React.useEffect(() => {
    const q = window.matchMedia("(any-pointer: coarse)");
    const update = () => setPcBlocked(!q.matches);
    update();
    q.addEventListener?.("change", update);
    return () => q.removeEventListener?.("change", update);
  }, []);
  return (
    <div className="relative">
    <canvas
      ref={ref}
      // no-callout: 꾹 누르고 그리는 동작이라 복사·붙여넣기 메뉴와 돋보기가 뜨면 획이 끊긴다
      className="no-callout mx-auto block w-full touch-none rounded-xl bg-input/40 ring-1 ring-foreground/10"
      // 화면 높이가 낮으면(휴대폰·태블릿 가로) 폭을 줄여 팝업이 화면 밖으로 넘치지 않게 — 비율은 그대로
      style={{ aspectRatio: `${W} / ${H}`, maxWidth: `calc((96dvh - 200px) * ${W / H})` }}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => {
        if (drawing.current !== null && !e.isPrimary) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drawing.current = e.pointerId;
        last.current = pos(e);
        line(e.currentTarget, last.current); // 점만 찍어도 남는다
      }}
      onPointerMove={(e) => {
        if (drawing.current === e.pointerId) line(e.currentTarget, pos(e));
      }}
      onPointerUp={end}
      onPointerCancel={end}
      onLostPointerCapture={end}
    />
    {pcBlocked && (
      <div className="absolute inset-0 z-10 grid place-content-center gap-1 rounded-xl bg-background/95 text-center ring-1 ring-foreground/10" onPointerDown={(e) => e.preventDefault()}>
        <strong className="text-lg">모바일에서 서명하세요</strong>
        <span className="px-4 text-xs text-muted-foreground">PC에서는 직접 그릴 수 없습니다. 저장된 서명을 쓰거나 휴대폰·태블릿에서 서명해 주세요.</span>
      </div>
    )}
    </div>
  );
}

/**
 * 획이 있는 부분만 남기고 빈 여백을 잘라낸 캔버스를 돌려준다.
 * 인쇄 칸은 이미지를 object-contain으로 맞추므로, 여백째 저장하면 칸이 클수록 서명이 작게 찍힌다.
 * 아무것도 그리지 않았으면 오류를 낸다 — 빈 그림이 '서명 완료'로 저장되지 않게.
 */
export function trimSignature(canvas: HTMLCanvasElement): HTMLCanvasElement {
  const ctx = canvas.getContext("2d");
  if (!ctx) return canvas;
  const { width: w, height: h } = canvas;
  const data = ctx.getImageData(0, 0, w, h).data;
  let top = h, left = w, right = -1, bottom = -1;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 8) {
        if (x < left) left = x;
        if (x > right) right = x;
        if (y < top) top = y;
        if (y > bottom) bottom = y;
      }
    }
  }
  if (right < 0) throw new Error("서명을 먼저 해 주세요.");
  const pad = Math.round(6 * (window.devicePixelRatio || 1));
  left = Math.max(0, left - pad);
  top = Math.max(0, top - pad);
  right = Math.min(w - 1, right + pad);
  bottom = Math.min(h - 1, bottom + pad);
  const out = document.createElement("canvas");
  out.width = right - left + 1;
  out.height = bottom - top + 1;
  out.getContext("2d")?.drawImage(canvas, left, top, out.width, out.height, 0, 0, out.width, out.height);
  return out;
}

/** PC에서는 서명을 저장하지 않는다(2026-11-29) — 빈 서명이 저장되지 않게 */
export const isPcSign = () => typeof window !== "undefined" && !window.matchMedia("(any-pointer: coarse)").matches;
/** 받은 서명을 지우기 전에 꼭 묻는다 — '지우기'(다시 쓰기)와 헷갈려 누르거나 스쳐 눌러 서명이 사라지지 않게 */
export const confirmClearSign = () => confirm("저장된 서명을 삭제할까요?");
export const clearSignFailed = (e: unknown) => alert(`서명을 삭제하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);

/** 캔버스를 PNG data URL로 굳힌다 — 서버가 R2에 바로 넣을 수 있는 형태 */
export function signatureDataUrl(canvas: HTMLCanvasElement): string {
  if (isPcSign()) throw new Error("모바일에서 서명하세요.");
  return trimSignature(canvas).toDataURL("image/png");
}

/**
 * 서명 칸 하나. 서명이 있으면 이미지를 보여주고, 없으면 '서명하기' 버튼만 둔다.
 * 인쇄물에는 이 이미지가 그대로 찍히고, 서명이 없으면 빈 칸으로 나가 수기로 받을 수 있다.
 */
export function SignatureField({
  label,
  signId,
  who,
  onChange,
  disabled,
  disabledText = "보기 전용 계정입니다",
}: {
  label: string;
  signId?: string;
  /** 이 칸의 이름 — 내 이름이면 저장된 서명을 쓸 수 있다 */
  who?: string;
  onChange: (id: string | undefined) => void;
  disabled?: boolean;
  /** 서명할 수 없는 까닭 */
  disabledText?: string;
}) {
  const url = usePhotoUrl(signId);
  const [open, setOpen] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);

  const clear = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
  };

  const put = async (blob: Blob) => {
    const id = await uploadPhoto(blob);
    onChange(id);
    // 다시 서명하면 옛 이미지는 지운다 — 정리일 뿐이라 실패해도 방금 받은 서명은 그대로 둔다
    if (signId) void deletePhoto(signId).catch(() => {});
    setOpen(false);
  };

  const save = async () => {
    if (isPcSign()) return alert("모바일에서 서명하세요.");
    const canvas = canvasRef.current;
    if (!canvas) return;
    setBusy(true);
    try {
      const blob = await new Promise<Blob | null>((resolve) => trimSignature(canvas).toBlob(resolve, "image/png"));
      if (!blob) throw new Error("서명을 이미지로 만들지 못했습니다");
      await put(blob);
    } catch (e) {
      alert(`서명을 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    /* 옆 칸(요청내용 등)과 아래끝을 정확히 맞추려고 세로로 늘어나는 구조를 쓴다.
       라벨 줄 높이를 아무리 맞춰도 글꼴·확대율에 따라 1~2px씩 어긋나므로,
       상자가 남는 높이를 채우게 두는 편이 확실하다(그리드가 칸을 같은 높이로 늘려 준다). */
    <div className="flex h-full flex-col gap-1.5">
      {/* 라벨 줄은 옆 칸(<Label> 한 줄)과 **똑같은 구조**여야 한다 — flex 줄로 만들면 인라인
          여백이 사라져 줄 높이가 2px 짧아지고 그만큼 상자가 위로 밀린다(실제로 겪은 문제).
          그래서 라벨은 그대로 두고 버튼만 절대배치로 띄운다 */}
      <div className="relative leading-none">
        {/* leading-none으로 줄 높이를 옆 칸의 라벨 블록(14px)과 같게 맞췄다. 그러면 글자가 살짝
            위로 붙으므로 transform으로만 내린다 — transform은 배치에 영향을 주지 않아 상자는 그대로다 */}
        <Label className="inline-block translate-y-[1.5px]">{label}</Label>
        <div className="absolute -top-[3px] right-0 flex items-center gap-0.5">
          <Button
            variant="ghost"
            size="icon-xs"
            disabled={disabled}
            onClick={() => setOpen(true)}
            aria-label={`${label} 서명하기`}
            title={signId ? "다시 서명" : "서명하기"}
          >
            <PenLine />
          </Button>
          {signId && (
            <Button
              variant="ghost"
              size="icon-xs"
              disabled={disabled}
              className="text-destructive hover:text-destructive"
              onClick={() => {
                if (!confirmClearSign()) return;
                onChange(undefined);
                void deletePhoto(signId).catch(() => {});
              }}
              aria-label={`${label} 서명 삭제`}
            >
              <Trash2 />
            </Button>
          )}
        </div>
      </div>

      <button
        type="button"
        disabled={disabled}
        onClick={() => setOpen(true)}
        onContextMenu={(e) => e.preventDefault()}
        className={cn(
          // no-callout: 저장된 서명을 길게 누르면 '이미지 저장' 메뉴가 뜨는 것을 막는다
          "no-callout flex min-h-16 w-full flex-1 items-center justify-center overflow-hidden rounded-xl bg-input/50 ring-1 ring-foreground/5 transition-colors",
          disabled ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-input/70",
        )}
      >
        {url ? (
          <img src={url} alt={`${label} 서명`} className="h-full max-h-full w-full min-h-0 object-contain p-1" />
        ) : (
          <span className="text-xs text-muted-foreground">
            {disabled ? disabledText : "눌러서 서명"}
          </span>
        )}
      </button>

      {/* 팝업 전체에 걸어 둔다 — 캔버스를 살짝 벗어나 눌러도 선택·돋보기가 뜨지 않게 */}
      <Dialog keepOpen open={open} onClose={() => setOpen(false)} className="no-callout max-w-lg sm:max-w-[min(96vw,1600px)] max-h-[96vh]">
        <DialogHeader>
          <DialogTitle>{label.endsWith("서명") ? label : `${label} 서명`}</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">아래 칸에 손가락이나 펜으로 서명해 주세요.</p>
        {open && <SignatureCanvas onReady={(c) => (canvasRef.current = c)} />}
        <UseSavedSign who={who} onUse={(v) => put(new Blob([Uint8Array.from(atob(v.slice(v.indexOf(",") + 1)), (ch) => ch.charCodeAt(0))], { type: "image/png" }))} />
        <DialogFooter>
          <Button variant="outline" onClick={clear}>
            <Eraser className="size-3.5" /> 지우기
          </Button>
          <Button variant="outline" onClick={() => setOpen(false)}>
            취소
          </Button>
          <Button disabled={busy} onClick={() => void save()}>
            {busy ? "저장 중…" : "저장"}
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
