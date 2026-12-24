import { cn } from "@/lib/utils";

/** 회사 로고 | RAS 위험성평가 시스템 — 로그인 화면과 상단바가 같이 쓴다(2026-12-24).
 *  lg = 로그인, bar = 상단바. tight는 '뒤로' 단추까지 있는 아주 좁은 화면에서 작은 글자를 뺀다 */
export function Brand({ size = "bar", tight }: { size?: "bar" | "lg"; tight?: boolean }) {
  const lg = size === "lg";
  return (
    <div role="img" aria-label="renewus RAS 위험성평가 시스템" className={cn("flex min-w-0 items-center", lg ? "gap-3" : "gap-2.5 md:gap-3")}>
      <img src="/logo-bar.png" alt="" className={cn("shrink-0", lg ? "w-[134px]" : "w-[88px] md:w-[110px]")} />
      <span className={cn("w-px shrink-0 bg-foreground/15", lg ? "h-7" : "h-6 md:h-7")} />
      <span className="min-w-0 whitespace-nowrap">
        <b className={cn("block font-bold", lg ? "text-lg leading-tight" : "text-sm leading-[17px] md:text-base md:leading-5")}>RAS</b>
        <span className={cn("block text-muted-foreground", lg ? "text-xs leading-tight" : "text-[11px] leading-[14px] md:text-xs md:leading-4", tight && "max-[359px]:hidden")}>위험성평가 시스템</span>
      </span>
    </div>
  );
}
