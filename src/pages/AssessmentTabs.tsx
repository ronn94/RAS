/**
 * 위험성평가 메뉴 — '정기평가'·'작업평가'·'상시평가' 세 탭.
 *
 * 셋은 주기가 다르다. 정기평가(위험성평가표)는 **공정 단위로 한 해 한 장**을, 작업평가는
 * **작업 한 건마다 한 장**을, 상시평가(TBM·일일교육)는 **작업 당일마다 한 장**을 쌓는다.
 * 필드가 거의 겹치지 않아 저장소와 화면을 따로 두되, 현장에서는 모두 '위험성평가'라
 * 한 메뉴 안에 탭으로 나란히 뒀다.
 *
 * 상세 화면이 열려 있으면 탭 줄은 감춘다 — 문서를 보는 중에 탭이 남아 있으면
 * 실수로 눌러 작성 중인 내용을 잃는다.
 */
import * as React from "react";
import { AssessmentsPage } from "@/pages/Assessments";
import { JobAssessmentsPage } from "@/pages/JobAssessments";
import { RoutinesPage, type Sub } from "@/pages/Routines";
import { PhoneKindContext } from "@/components/phoneList";
import { useStore } from "@/store";
import { TAB_ACTIONS_ID } from "@/components/TabActions";
import { FilterPills, Segment, useSplit } from "@/components/pageHead";
import { cn, scrollPageTop } from "@/lib/utils";

type Tab = "regular" | "job" | "routine";

export function AssessmentTabs({ start, openId, focusRow, onOpen }: { /** 처리할 일에서 고른 종류를 바로 연다 */ start?: "job" | Sub; openId: string | null; focusRow?: string | null; onOpen: (id: string | null) => void }) {
  const { assessments, jobAssessments, routines, settings, loading } = useStore();
  const [tab, setTab] = React.useState<Tab>(!start ? "regular" : start === "job" ? "job" : "routine");
  /** 상시평가 안의 TBM·일일교육 — 휴대폰은 제목 메뉴에서 바로 고른다 */
  const [sub, setSub] = React.useState<Sub>(start === "education" ? "education" : "tbm");

  /* 알림·대시보드에서 id로 바로 들어올 수 있다 — 그 id가 어느 쪽 문서인지 보고 탭을 맞춘다 */
  React.useEffect(() => {
    if (!openId) return;
    if (jobAssessments.some((v) => v.id === openId)) setTab("job");
    else if (routines.some((v) => v.id === openId)) {
      setTab("routine");
      setSub(routines.find((v) => v.id === openId)?.kind === "education" ? "education" : "tbm");
    } else if (assessments.some((v) => v.id === openId)) setTab("regular");
  }, [openId, assessments, jobAssessments, routines]);

  const detailOpen =
    !!openId &&
    (assessments.some((v) => v.id === openId) ||
      jobAssessments.some((v) => v.id === openId) ||
      routines.some((v) => v.id === openId));
  /** 아직 받는 중이면 0이라고 적지 않는다 */
  const n = (xs: unknown[]) => (loading && !xs.length ? undefined : xs.length);
  const tbms = routines.filter((v) => v.kind === "tbm");
  const phoneKinds = {
    value: tab === "routine" ? sub : tab,
    onChange: (k: string) => {
      if (k === "tbm" || k === "education") {
        setTab("routine");
        setSub(k);
      } else setTab(k as Tab);
      onOpen(null);
      scrollPageTop();
    },
    items: [
      { key: "regular", label: "정기평가", count: n(assessments) },
      { key: "job", label: "작업평가", count: n(jobAssessments) },
      { key: "tbm", label: "TBM", count: n(tbms) },
      { key: "education", label: "일일교육", count: loading && !routines.length ? undefined : routines.length - tbms.length },
    ],
  };
  /** PC 2열 — 머리를 한 줄로 줄이고, 문서를 골라도 목록과 함께 그대로 둔다(작성 화면에서만 감춘다 — .split-head) */
  const split = useSplit();
  const showHead = !detailOpen || (split && tab !== "regular");

  return (
    <PhoneKindContext.Provider value={phoneKinds}>
    <div className="space-y-4">
      {showHead && (
        <div className={cn("no-print write-hide hidden items-center md:flex", split ? "split-head h-11 gap-4" : "flex-wrap gap-x-3 gap-y-4")}>
          <h1 className="shrink-0 text-[22px] leading-tight font-extrabold">위험성평가</h1>
          <p className={cn("min-w-0 flex-1 text-sm text-muted-foreground", split && "hidden")}><span className="hidden lg:inline">{settings.org.facility}</span></p>
          <div className={split ? undefined : "order-last basis-full"}>
            <Segment
              label="평가 종류"
              value={tab}
              onChange={(k) => {
                setTab(k);
                onOpen(null); // 탭을 바꾸면 열려 있던 문서는 닫는다(다른 종류의 id가 남지 않게)
              }}
              items={[
                { key: "regular", label: "정기평가", count: n(assessments) },
                { key: "job", label: "작업평가", count: n(jobAssessments) },
                { key: "routine", label: "상시평가", count: n(routines) },
              ]}
            />
          </div>
          {split && tab === "routine" && (
            <FilterPills
              value={sub}
              onChange={(k) => {
                setSub(k);
                onOpen(null);
              }}
              items={[
                { key: "tbm", label: "TBM", count: tbms.length },
                { key: "education", label: "일일교육", count: routines.length - tbms.length },
              ]}
            />
          )}
          <div id={TAB_ACTIONS_ID} className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-2" />
        </div>
      )}

      {tab === "regular" && <AssessmentsPage openId={openId} focusRow={focusRow} onOpen={onOpen} />}
      {tab === "job" && <JobAssessmentsPage openId={openId} onOpen={onOpen} />}
      {tab === "routine" && <RoutinesPage sub={sub} onSub={setSub} openId={openId} onOpen={onOpen} />}
    </div>
    </PhoneKindContext.Provider>
  );
}
