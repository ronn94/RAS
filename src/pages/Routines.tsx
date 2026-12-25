/**
 * 상시평가 — 'TBM'과 '일일교육' 두 서브탭.
 *
 * 정기평가·작업평가가 '평가표'라면 상시평가는 **작업 당일의 기록**이다. 둘 다 같은
 * 저장소(`routine_assessments`)에 `kind`로 구분해 담기지만, 서식이 달라 화면은 따로 둔다.
 * 목록·서명·권한·잠금 규칙은 그대로 나눠 쓴다.
 */
import { TbmsPage } from "@/pages/Tbms";
import { EducationsPage } from "@/pages/Educations";
import { FilterPills, useSplit } from "@/components/pageHead";
import { useStore } from "@/store";

export type Sub = "tbm" | "education";

export function RoutinesPage({ sub, onSub: setSub, openId, onOpen }: { sub: Sub; onSub: (s: Sub) => void; openId: string | null; onOpen: (id: string | null) => void }) {
  const { routines } = useStore();
  const split = useSplit(); // PC 2열은 맨 윗줄(AssessmentTabs)에서 고른다

  const tbmCount = routines.filter((v) => v.kind === "tbm").length;
  const educationCount = routines.filter((v) => v.kind === "education").length;
  const detailOpen = !!openId && routines.some((v) => v.id === openId);

  const SUBS: { key: Sub; label: string; count: number }[] = [
    { key: "tbm", label: "TBM", count: tbmCount },
    { key: "education", label: "일일교육", count: educationCount },
  ];

  return (
    <div className={split ? undefined : "space-y-4"}>
      {!split && !detailOpen && (
        <FilterPills
          className="write-hide max-md:hidden"
          value={sub}
          onChange={(k) => {
            setSub(k);
            onOpen(null);
          }}
          items={SUBS}
        />
      )}

      {sub === "tbm" ? (
        <TbmsPage openId={openId} onOpen={onOpen} />
      ) : (
        <EducationsPage openId={openId} onOpen={onOpen} />
      )}
    </div>
  );
}
