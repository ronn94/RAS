import { Filter } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";

/** 목록 화면의 필터 열기/닫기(2026-12-04) — 검색·필터·인쇄 같은 도구를 한 아이콘 아래로 접어 둔다.
 *  필터가 걸려 있으면 점을 찍어 접혀 있어도 알 수 있게 한다 */
export function FilterButton({ open, onToggle, active }: { open: boolean; onToggle: () => void; active?: boolean }) {
  return (
    <Button
      variant={open ? "default" : "outline"}
      size="icon-lg"
      className="relative"
      aria-expanded={open}
      aria-label="필터"
      title={open ? "필터 접기" : "필터 · 검색 열기"}
      onClick={onToggle}
    >
      <Filter />
      {active && !open && <span className={cn("absolute -top-0.5 -right-0.5 size-2.5 rounded-full bg-destructive ring-2 ring-background")} />}
    </Button>
  );
}
