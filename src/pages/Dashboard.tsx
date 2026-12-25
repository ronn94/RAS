import * as React from "react";
import { Camera, CheckCircle2, ChevronDown, ChevronRight, ClipboardList, Hash, MessageSquareText, OctagonAlert, PencilLine, Printer, ShieldAlert, Timer } from "lucide-react";
import { Badge, Button, Card, CardContent, CardHeader, CardTitle, Select } from "@/components/ui";
import { BarList, DoneRing, RiskHeatmap } from "@/components/charts";
import { PageHead } from "@/components/pageHead";
import { RiskChip } from "@/components/rowEditor";
import type { HighRiskFilter } from "@/pages/HighRisk";
import { DashboardSheet } from "@/print/DashboardSheet";
import { MonthlyReportSheet } from "@/print/MonthlyReportSheet";
import { availableMonths, buildMetrics, entriesImprovedIn, monthKey, monthLabel, type Entry } from "@/lib/metrics";
import { riskAfter, riskBefore } from "@/lib/risk";
import { reviewOf } from "@/lib/types";
import { useStore } from "@/store";
import type { ViewKey } from "@/components/shell";
import { printDoc } from "@/lib/printDoc";

type Go = { id?: string; row?: string; filter?: HighRiskFilter };

/** 평가 항목 한 줄 — 누르면 그 평가표의 그 줄이 열린다 */
function EntryRow({ e, risk, right, compact, onOpen }: { /** 좁은 카드 안 — 공정 이름을 늘 아랫줄에 */ compact?: boolean; e: Entry; risk?: number | null; right?: React.ReactNode; onOpen: () => void }) {
  return (
    <button type="button" onClick={onOpen} className="flex min-h-[52px] w-full items-center gap-3 border-t py-2 text-left first:border-t-0 hover:bg-muted/60">
      <RiskChip value={risk === undefined ? riskBefore(e.row) : risk} />
      <span className={`min-w-0 flex-1 ${compact ? "" : "@3xl/main:flex @3xl/main:items-center @3xl/main:gap-4"}`}>
        <b className="block text-[15px] leading-snug break-keep @3xl/main:min-w-0 @3xl/main:flex-1">{e.row.hazard || "내용 미입력"}</b>
        <span className={`mt-0.5 flex items-center gap-2 text-xs text-muted-foreground ${compact ? "" : "@3xl/main:mt-0 @3xl/main:w-72"}`}>
          <span className="min-w-0 truncate @3xl/main:flex-1">{e.assessment.process || "공정 미입력"}</span>
          {right}
        </span>
      </span>
      <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
    </button>
  );
}

function More({ open, rest, onToggle }: { open: boolean; rest: number; onToggle: () => void }) {
  return (
    <button type="button" onClick={onToggle} className="flex h-11 w-full items-center justify-center gap-1 border-t text-sm font-bold text-accent-foreground hover:bg-muted/60">
      {open ? "접기" : `${rest}건 더 보기`}
      <ChevronDown className={`size-4 transition-transform ${open ? "rotate-180" : ""}`} />
    </button>
  );
}

export function DashboardPage({ onNavigate }: { onNavigate: (v: ViewKey, o?: Go) => void }) {
  const { assessments, hazardInfos, surveys, stopWorks, settings, coreLoading } = useStore();
  const m = React.useMemo(() => buildMetrics(assessments, hazardInfos), [assessments, hazardInfos]);
  const [cell, setCell] = React.useState<string | null>(null);
  const [cellAfter, setCellAfter] = React.useState<string | null>(null);
  const [updatesExpanded, setUpdatesExpanded] = React.useState(false);

  /* 인쇄 — 회의자료용 상세 보고서와 게시용 월간 보고서 둘 중 고른 것만 DOM에 둔다.
     둘 다 렌더해 두고 CSS로 감추면 .print-root의 display:block !important와 부딪힌다. */
  const [sheet, setSheet] = React.useState<"detail" | "monthly">("detail");
  const [printTick, setPrintTick] = React.useState(0);
  const [month, setMonth] = React.useState(monthKey());
  const months = React.useMemo(() => availableMonths(m.entries), [m.entries]);
  React.useEffect(() => {
    if (printTick > 0) printDoc();
  }, [printTick]);
  const print = (kind: "detail" | "monthly") => {
    setSheet(kind);
    setPrintTick((t) => t + 1);
  };

  const monthUpdates = React.useMemo(() => entriesImprovedIn(m.entries, month), [m.entries, month]);
  const UPDATES_COLLAPSED_COUNT = 6;
  const visibleUpdates = updatesExpanded ? monthUpdates : monthUpdates.slice(0, UPDATES_COLLAPSED_COUNT);
  /** 아직 개선 안 된 항목 — 기한 지난 것, 7일 안에 닥친 것, 위험성 높은 순 */
  const [openExpanded, setOpenExpanded] = React.useState(false);
  const urgency = (left: number | null) => (left === null || left > 7 ? 2 : left < 0 ? 0 : 1);
  const notDone = [...m.notDone].sort((a, b) => urgency(a.left) - urgency(b.left) || (riskBefore(b.row) ?? 0) - (riskBefore(a.row) ?? 0));
  const visibleNotDone = openExpanded ? notDone : notDone.slice(0, UPDATES_COLLAPSED_COUNT);
  const openEntry = (e: Entry) => onNavigate("assessments", { id: e.assessment.id, row: e.row.id });

  const cellEntries = cell ? m.entries.filter((e) => `${e.row.p}-${e.row.s}` === cell) : [];
  const cellAfterEntries = cellAfter ? m.entries.filter((e) => `${e.row.p2}-${e.row.s2}` === cellAfter) : [];

  /** 아직 손대지 않은 의견 — 방치되면 의견청취 제도가 굴러가지 않는다 */
  const pendingSurveys = surveys.filter((v) => reviewOf(v) === "접수").length;

  /** 아직 재개되지 않은 작업중지 — 현장이 멈춰 있다는 뜻이라 가장 먼저 봐야 한다 */
  const openStopWorks = stopWorks.filter((v) => v.status === "중지" || v.status === "조치중").length;

  /** 여러 평가표에 걸치면 목록으로, 한 건이면 그 줄로 바로 간다 */
  const toEntry = (xs: Entry[]) => () => (xs.length === 1 ? openEntry(xs[0]) : onNavigate("assessments", xs.length && xs.every((x) => x.assessment.id === xs[0].assessment.id) ? { id: xs[0].assessment.id } : undefined));
  const places = (xs: Entry[]) => [...new Set(xs.map((x) => x.assessment.process).filter(Boolean))].join(", ");
  const due = (d: string) => `${Number(d.slice(5, 7))}.${Number(d.slice(8, 10))}`;
  const allTodos = [
    { label: "조치 중인 작업중지", sub: "아직 작업이 재개되지 않음", n: openStopWorks, red: true, icon: <OctagonAlert />, go: () => onNavigate("stopworks") },
    { label: "개선기한 지난 항목", sub: m.overdueAll.length === 1 ? `${places(m.overdueAll)} · ${due(m.overdueAll[0].row.dueDate)}까지` : places(m.overdueAll), n: m.overdueAll.length, red: true, icon: <Timer />, go: toEntry(m.overdueAll) },
    { label: "7일 안에 끝낼 항목", sub: places(m.soonAll), n: m.soonAll.length, icon: <Timer />, go: toEntry(m.soonAll) },
    { label: "개선 안 된 고위험군", sub: places(m.open), n: m.open.length, red: true, icon: <ShieldAlert />, go: () => onNavigate("highrisk", { filter: "open" }) },
    { label: "검토하지 않은 의견", sub: "설문지", n: pendingSurveys, icon: <MessageSquareText />, go: () => onNavigate("surveys") },
    { label: "개선 전·후 사진 없음", sub: `고위험군 ${m.high.length}건 중`, n: m.gaps.noPhoto.length, icon: <Camera />, go: () => onNavigate("highrisk", { filter: "nophoto" }) },
    { label: "개선대책 없음", sub: `고위험군 ${m.high.length}건 중`, n: m.gaps.noMeasure.length, icon: <PencilLine />, go: () => onNavigate("highrisk", { filter: "nomeasure" }) },
    { label: "평가코드 없음", sub: places(m.gaps.noCode), n: m.gaps.noCode.length, icon: <Hash />, go: toEntry(m.gaps.noCode) },
    { label: "개선예정일 없음", sub: places(m.gaps.noDue), n: m.gaps.noDue.length, icon: <Timer />, go: toEntry(m.gaps.noDue) },
    { label: "유해위험정보 없는 공정", sub: `평가표 ${assessments.length}개 중`, n: m.gaps.noHazardInfo.length, icon: <ClipboardList />, go: () => onNavigate("hazardinfo") },
  ];
  const todos = allTodos.filter((x) => x.n > 0);
  const now = new Date();

  return (
    <div className="space-y-4">
      <PageHead desc={`${now.getFullYear()}년 ${now.getMonth() + 1}월 ${now.getDate()}일`} className="max-md:hidden">
        <Button variant="outline" onClick={() => print("detail")}><Printer />회의자료</Button>
        <Button variant="outline" onClick={() => print("monthly")} title="A4 1장 · 열람 명단 포함"><Printer />{Number(month.slice(5))}월 게시용</Button>
      </PageHead>

      {/* 먼저 할 일 — 남은 것이 있는 항목만 */}
      <h2 className="no-print text-lg font-extrabold md:sr-only">먼저 할 일</h2>
      {coreLoading ? (
        <p className="no-print rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground border">불러오는 중…</p>
      ) : todos.length === 0 ? (
        <p className="no-print flex items-center justify-center gap-2 rounded-2xl bg-card p-6 text-[15px] font-bold text-accent-foreground border"><CheckCircle2 className="size-5" />지금 할 일이 없습니다</p>
      ) : (
        <div className="no-print max-md:rounded-2xl max-md:bg-card max-md:py-1 max-md:ring-1 max-md:ring-border md:grid md:grid-cols-[repeat(auto-fit,minmax(200px,1fr))] md:gap-3">
          {todos.map((x) => (
            <button key={x.label} type="button" onClick={x.go} className="flex min-h-16 w-full items-center gap-3 px-4 text-left hover:bg-muted/60 max-md:not-first:border-t md:h-[84px] md:gap-3 md:rounded-2xl md:bg-card md:ring-1 md:ring-border">
              <span className={`md:hidden @min-[1200px]/main:block [&_svg]:size-6 ${x.red ? "text-destructive" : "text-[#8a5600]"}`}>{x.icon}</span>
              <span className="min-w-0 flex-1"><b className="block text-[15px] break-keep @2xl/main:@max-[1200px]/main:text-sm">{x.label}</b><span className="block truncate text-xs text-muted-foreground">{x.sub}</span></span>
              <b className={`text-lg tabular-nums md:text-[28px] ${x.red ? "text-destructive" : ""}`}>{x.n}</b>
              <ChevronRight className="size-[18px] shrink-0 text-muted-foreground md:hidden" />
            </button>
          ))}
        </div>
      )}

      <div className="no-print flex flex-col gap-4 @4xl/main:flex-row">
        {/* 개선 현황 */}
        <Card className="py-4 @4xl/main:order-2 @4xl/main:w-72">
          <CardContent className="flex items-center gap-4 px-4 @4xl/main:flex-col @4xl/main:gap-3">
            <CardTitle className="hidden self-stretch @4xl/main:block">개선 현황</CardTitle>
            <span className="@4xl/main:hidden"><DoneRing value={m.completionRateAll} size={104} /></span>
            <span className="hidden @4xl/main:block"><DoneRing value={m.completionRateAll} size={156} /></span>
            <div className="min-w-0 flex-1 space-y-2 self-stretch text-[15px]">
              <CardTitle className="@4xl/main:hidden">개선 현황</CardTitle>
              <p className="flex"><span className="flex-1 text-muted-foreground">전체</span><b className="tabular-nums">{m.doneAll} / {m.entries.length}</b></p>
              <p className="flex"><span className="flex-1 text-muted-foreground">고위험군</span><b className="tabular-nums">{m.done} / {m.high.length}</b></p>
            </div>
          </CardContent>
        </Card>

        <Card className="min-w-0 flex-1 gap-1 py-3">
          <CardHeader className="flex items-center px-4">
            <CardTitle className="flex-1">아직 개선 안 된 항목 {notDone.length}</CardTitle>
            <span className="text-xs text-muted-foreground">급한 것 먼저</span>
          </CardHeader>
          <CardContent className="px-4">
            {notDone.length === 0 ? (
              <p className="py-6 text-center text-sm text-muted-foreground">모든 항목이 개선 완료되었습니다</p>
            ) : (
              visibleNotDone.map((e) => (
                <EntryRow key={e.row.id} e={e} onOpen={() => openEntry(e)} right={
                  e.left !== null && e.left < 0 ? <Badge className="bg-[#fbe3e3] text-[#a91f1f]">{due(e.row.dueDate)} 지남</Badge>
                    : <span className="shrink-0 text-xs text-muted-foreground">{e.row.dueDate ? `${due(e.row.dueDate)}까지` : "기한 없음"}</span>
                } />
              ))
            )}
            {notDone.length > UPDATES_COLLAPSED_COUNT && <More open={openExpanded} rest={notDone.length - UPDATES_COLLAPSED_COUNT} onToggle={() => setOpenExpanded((v) => !v)} />}
          </CardContent>
        </Card>
      </div>

      {/* 위험성 분포 — 개선 전/후 나란히, 공정별·분류별 건수 */}
      <div className="no-print grid grid-cols-1 gap-4 @2xl/main:grid-cols-2">
        {([["개선 전 위험성", m.heat, cell, setCell, cellEntries], ["개선 후 위험성", m.heatAfter, cellAfter, setCellAfter, cellAfterEntries]] as const).map(([t, counts, sel, onSel, list], i) => (
          <Card key={t} className="gap-3 py-4">
            <CardHeader className="px-4"><CardTitle>{t}</CardTitle></CardHeader>
            <CardContent className="space-y-3 px-4">
              <RiskHeatmap counts={counts} likelihoodMax={settings.risk.likelihood.length} severityMax={settings.risk.severity.length} selected={sel} onSelect={onSel} />
              {sel && (
                <div className="max-h-80 overflow-y-auto rounded-xl bg-page px-3">
                  {list.map((e) => <EntryRow compact key={e.row.id} e={e} risk={i ? riskAfter(e.row) : riskBefore(e.row)} onOpen={() => openEntry(e)} />)}
                </div>
              )}
            </CardContent>
          </Card>
        ))}
        <Card className="gap-3 py-4">
          <CardHeader className="px-4"><CardTitle>공정별 평가 항목</CardTitle></CardHeader>
          <CardContent className="px-4"><BarList data={m.byProcess} /></CardContent>
        </Card>
        <Card className="gap-3 py-4">
          <CardHeader className="px-4"><CardTitle>위험분류별 고위험군</CardTitle></CardHeader>
          <CardContent className="px-4"><BarList data={m.byClass} emptyLabel="고위험군이 없습니다" /></CardContent>
        </Card>
      </div>

      {/* 그달에 개선된 항목 — 여기서 고른 달이 '게시용' 보고서의 달이 된다 */}
      <Card className="no-print gap-2 py-3">
        <CardHeader className="flex items-center gap-2 px-4">
          <CardTitle className="flex-1">{Number(month.slice(5))}월에 개선한 항목 {monthUpdates.length}</CardTitle>
          <Select value={month} onChange={(e) => setMonth(e.target.value)} aria-label="개선 항목과 게시용 보고서의 달">
            {months.map((ym) => <option key={ym} value={ym}>{monthLabel(ym)}</option>)}
          </Select>
        </CardHeader>
        <CardContent className="px-4">
          {monthUpdates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">이 달에 개선한 항목이 없습니다</p>
          ) : (
            visibleUpdates.map((e) => <EntryRow key={e.row.id} e={e} risk={riskAfter(e.row) ?? riskBefore(e.row)} onOpen={() => openEntry(e)} right={<span className="shrink-0 text-xs text-muted-foreground tabular-nums">{due(e.row.improveDate)}</span>} />)
          )}
          {monthUpdates.length > UPDATES_COLLAPSED_COUNT && <More open={updatesExpanded} rest={monthUpdates.length - UPDATES_COLLAPSED_COUNT} onToggle={() => setUpdatesExpanded((v) => !v)} />}
        </CardContent>
      </Card>
      <div className="no-print grid grid-cols-2 gap-2 md:hidden">
        <Button variant="outline" size="lg" onClick={() => print("detail")}><Printer />회의자료</Button>
        <Button variant="outline" size="lg" onClick={() => print("monthly")}><Printer />{Number(month.slice(5))}월 게시용</Button>
      </div>

      {/* 인쇄용 보고서 — 고른 한 종류만 렌더한다 */}
      {sheet === "monthly" ? (
        <MonthlyReportSheet metrics={m} month={month} assessmentCount={assessments.length} />
      ) : (
        <DashboardSheet metrics={m} assessmentCount={assessments.length} />
      )}
    </div>
  );
}
