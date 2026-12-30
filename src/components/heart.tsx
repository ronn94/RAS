/**
 * 아차사고/개선 제보의 하트(2026-12-30) — '저도 겪었어요'. 글자 없이 하트와 숫자만 보인다(뜻은 화면 읽기 프로그램용 이름으로만 둔다).
 * 한 사람이 한 번, 다시 누르면 취소. 누가 눌렀는지는 서버가 화면으로 보내지 않는다.
 */
import * as React from "react";
import { Heart } from "lucide-react";
import { heartNearMiss, listHearts, type Hearts } from "@/lib/db";
import { cn } from "@/lib/utils";

export type HeartState = { count: (id: string) => number; mine: (id: string) => boolean; can: boolean; toggle: (id: string) => void };

export function useHearts(): HeartState {
  const [h, setH] = React.useState<Hearts>({ counts: {}, mine: [], can: false });
  const latest = React.useRef(h);
  const apply = (next: Hearts) => { latest.current = next; setH(next); };
  /** 제보마다 마지막에 누른 상태 — 빠르게 여러 번 눌러도 끝 상태만 서버와 맞춘다 */
  const want = React.useRef(new Map<string, boolean>());
  React.useEffect(() => { listHearts().then((x) => { if (!want.current.size) apply(x); }).catch(() => undefined); }, []); // 하트를 못 받아도 제보는 볼 수 있다

  const put = (id: string, on: boolean, count: number) => {
    const cur = latest.current;
    apply({ ...cur, counts: { ...cur.counts, [id]: Math.max(0, count) }, mine: on ? [...new Set([...cur.mine, id])] : cur.mine.filter((x) => x !== id) });
  };
  const toggle = (id: string) => {
    const was = latest.current.mine.includes(id), n = latest.current.counts[id] ?? 0;
    put(id, !was, n + (was ? -1 : 1));
    const running = want.current.has(id);
    want.current.set(id, !was);
    if (running) return;
    void (async () => {
      let saved = { on: was, count: n };
      try {
        for (let on = want.current.get(id)!; saved.on !== on; on = want.current.get(id)!) saved = await heartNearMiss(id, on);
      } catch { /* 저장된 상태로 되돌린다 */ }
      want.current.delete(id);
      put(id, saved.on, saved.count);
    })();
  };
  return { count: (id) => h.counts[id] ?? 0, mine: (id) => h.mine.includes(id), can: h.can, toggle };
}

/** 하트 단추 — 이름 없이 들어온 접속에는 숫자만 보인다. 목록 위에 얹을 때는 small(누르는 자리는 44px 그대로).
 *  column은 목록 줄의 오른쪽 끝 칸 — 테두리 없이 하트 아래에 수를 적고, 칸 전체가 눌린다 */
export function HeartButton({ id, hearts, small, column, className }: { id: string; hearts: HeartState; small?: boolean; column?: boolean; className?: string }) {
  const n = hearts.count(id), on = hearts.mine(id);
  if (!hearts.can && !n) return column ? <span className="w-3 shrink-0" /> : null;
  const look = column ? cn("flex w-14 shrink-0 flex-col items-center justify-center gap-0.5 text-[15px] leading-5 font-bold tabular-nums", on ? "text-[#9b1b40]" : "text-foreground", className) : cn("inline-flex shrink-0 items-center justify-center gap-1.5 rounded-full border text-sm font-bold tabular-nums", small ? "h-9 min-w-9 px-2.5" : "h-11 min-w-11 px-3", on ? "border-[#e88ba3] bg-[#ffeef2] text-[#9b1b40]" : "border-field bg-white text-foreground", className);
  const inside = <><Heart aria-hidden className={cn(column ? "size-6" : "size-5", on && "fill-[#d92b5c] text-[#d92b5c]")} />{n > 0 && <span>{n}</span>}</>;
  if (!hearts.can) return <span className={look} role="img" aria-label={`저도 겪었어요 ${n}명`}>{inside}</span>;
  return (
    <button type="button" aria-pressed={on} aria-label={`저도 겪었어요${n ? ` ${n}명` : ""}`} onClick={() => hearts.toggle(id)}
      className={cn(look, "relative", column ? "active:[&_svg]:scale-90" : "transition-transform active:scale-90", small && "after:absolute after:-inset-1 after:content-['']")}>{inside}</button>
  );
}
