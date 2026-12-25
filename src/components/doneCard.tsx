/**
 * 아차사고 — 조치가 끝난 카드(2026-12-25, 시안 2안).
 * 목록의 카드에 '해결!' 도장이 찍히고, 누르면 카드가 뒤집혀 조치 결과(전후 비교·내용·담당)가 나온다.
 */
import * as React from "react";
import { ChevronsLeftRight } from "lucide-react";
import { usePhotoUrl } from "@/components/photo";
import { donePair, doneDays, type NearMiss } from "@/lib/nearMiss";

/** 이미 도장이 찍히는 걸 본 카드 — 목록을 다시 열 때마다 되풀이하지 않는다 */
const seen = new Set<string>();

/** '해결!' 도장. 처음 보일 때 한 번만 쾅 찍힌다. order는 여러 장이 차례로 찍히게 하는 순서 */
export function DoneStamp({ v, order = 0, className }: { v: NearMiss; order?: number; className?: string }) {
  const [fresh] = React.useState(() => !seen.has(v.id));
  React.useEffect(() => void seen.add(v.id), [v.id]);
  const md = /^\d{4}-(\d{2})-(\d{2})$/.exec(v.doneDate ?? "");
  return (
    <svg
      viewBox="0 0 120 120"
      role="img"
      aria-label={`해결 도장${v.doneDate ? `, ${v.doneDate} 조치완료` : ""}`}
      className={`nm-stamp ${fresh ? "fresh" : ""} ${className ?? ""}`}
      style={fresh ? { animationDelay: `${250 + Math.min(order, 5) * 160}ms` } : undefined}
    >
      <circle cx="60" cy="60" r="55" fill="#fff" stroke="#d62828" strokeWidth="5" />
      <circle cx="60" cy="60" r="46" fill="none" stroke="#d62828" strokeWidth="2" strokeDasharray="3 4" />
      <text x="61" y="65" textAnchor="middle" fontSize="31" fontWeight="800" fill="#d62828">해결!</text>
      <text x="60" y="84" textAnchor="middle" fontSize="12" fontWeight="700" fill="#d62828">{md ? `${Number(md[1])}.${Number(md[2])} 완료` : "조치완료"}</text>
    </svg>
  );
}

/** 개선 전·후 사진을 겹쳐 두고 가운데 손잡이를 밀어 견준다 */
function Compare({ before, after }: { before: string; after: string }) {
  const a = usePhotoUrl(before), b = usePhotoUrl(after);
  const [pos, setPos] = React.useState(50);
  const ref = React.useRef<HTMLDivElement>(null);
  const move = (e: React.PointerEvent) => {
    const r = ref.current!.getBoundingClientRect();
    setPos(Math.max(0, Math.min(100, ((e.clientX - r.left) / r.width) * 100)));
  };
  const tag = "pointer-events-none absolute top-2.5 rounded-full px-2.5 py-0.5 text-xs font-bold text-white transition-opacity";
  return (
    <div
      ref={ref}
      role="slider"
      tabIndex={0}
      aria-label="조치 전후 사진 비교"
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(pos)}
      aria-valuetext={`조치 전 ${Math.round(pos)}%`}
      className="relative aspect-[4/3] cursor-ew-resize touch-pan-y overflow-hidden rounded-xl bg-muted outline-none select-none focus-visible:ring-3 focus-visible:ring-ring/50"
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); move(e); }}
      onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) move(e); }}
      onKeyDown={(e) => {
        const d = { ArrowLeft: -5, ArrowDown: -5, ArrowRight: 5, ArrowUp: 5 }[e.key];
        if (d) { e.preventDefault(); setPos((p) => Math.max(0, Math.min(100, p + d))); }
      }}
    >
      {b && <img src={b} alt="조치 후" draggable={false} className="absolute inset-0 size-full object-cover" />}
      {a && <img src={a} alt="조치 전" draggable={false} className="absolute inset-0 size-full object-cover" style={{ clipPath: `inset(0 ${100 - pos}% 0 0)` }} />}
      <span className={`${tag} left-2.5 bg-ink`} style={{ opacity: pos > 22 ? 1 : 0 }}>조치 전</span>
      <span className={`${tag} right-2.5 bg-[#0a6b4b]`} style={{ opacity: pos < 78 ? 1 : 0 }}>조치 후</span>
      <span aria-hidden className="pointer-events-none absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow-[0_0_6px_rgba(0,0,0,.35)]" style={{ left: `${pos}%` }}>
        <span className="absolute top-1/2 left-1/2 grid size-11 -translate-1/2 place-content-center rounded-full bg-white text-ink shadow-md"><ChevronsLeftRight className="size-5" /></span>
      </span>
    </div>
  );
}

/** 카드 뒷면 — 색 바탕(tone) 위에 흰 칸을 얹는다. 색에 상관없이 글이 잘 읽힌다 */
export function DoneBack({ v, tone, onClose, children }: { v: NearMiss; tone: string; onClose: () => void; /** 아래 단추 */ children: React.ReactNode }) {
  const pair = donePair(v), days = doneDays(v);
  const who = [v.name && ["제보", v.name], v.doneBy?.trim() && ["조치", v.doneBy]].filter(Boolean) as [string, string][];
  return (
    <div className={`${tone} p-3`}>
      <button type="button" onClick={onClose} title="접기" className="flex w-full items-center gap-2 px-1 pt-0.5 pb-3 text-left text-white">
        <span className="min-w-0 flex-1 truncate text-xl leading-tight font-bold">{v.location || "(위치 없음)"}</span>
        <span className="shrink-0 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-bold text-emerald-800">{days === null ? "조치완료" : days === 0 ? "그날 바로 해결" : `${days}일 만에 해결`}</span>
      </button>
      <div className="space-y-3 rounded-2xl bg-card p-3 text-foreground">
        {pair && (
          <div>
            <Compare before={pair[0]} after={pair[1]} />
            <p className="mt-1.5 text-center text-xs text-muted-foreground">가운데 손잡이를 밀면 전후를 볼 수 있습니다</p>
          </div>
        )}
        {v.doneNote?.trim() && (
          <div className="px-1">
            <h3 className="mb-1 text-xs font-bold text-muted-foreground">이렇게 고쳤습니다</h3>
            <p className="text-[15px] leading-relaxed break-keep wrap-anywhere whitespace-pre-wrap">{v.doneNote}</p>
          </div>
        )}
        {who.length > 0 && <p className="flex flex-wrap gap-x-3 border-t px-1 pt-2.5 text-sm text-muted-foreground">{who.map(([k, n]) => <span key={k}>{k} <b className="text-foreground">{n}</b></span>)}</p>}
        {children}
      </div>
    </div>
  );
}
