/**
 * 작업중지권 — 작업중지 요청서와 우선조치 요청서를 한 메뉴에서 다룬다.
 *
 * 두 서식은 성격이 달라(전자는 근로자의 권리 행사, 후자는 점검자·본사의 발행)
 * 목록을 탭으로 나눈다. 작업중지명령서는 별도 문서가 아니라 **작업중지 1건의
 * 게시용 출력물**이라 상세 화면의 인쇄 버튼으로만 나온다.
 */
import * as React from "react";
import { FileWarning, Lock, LockOpen, OctagonAlert, Plus, Printer, Trash2 } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  CardContent,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { StopWorkDetail } from "@/pages/StopWorkDetail";
import { PriorityActionDetail } from "@/pages/PriorityActionDetail";
import { StopWorkReportSheet, availableHalves, halfLabel } from "@/print/StopWorkReportSheet";
import { inspectionMoved, DEFAULT_STOPWORK_TICKER } from "@/lib/settings";
import {
  PRIORITY_STATUSES,
  STOP_STATUSES,
  type PriorityAction,
  type StopWork,
} from "@/lib/types";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";
import { FilterButton } from "@/components/filterToggle";
import { MobileList, SummaryChips, monthGroup, shortDate } from "@/components/mobileList";

/** 상태별 색 — '중지'는 지금 멈춰 있다는 뜻이라 가장 강하게 */
const STOP_TONE: Record<string, string> = {
  중지: "bg-destructive/10 text-destructive",
  조치중: "text-foreground",
  재개: "bg-series-1/10 text-series-1",
  중단: "bg-destructive/10 text-destructive",
};
const PRIORITY_TONE: Record<string, string> = {
  발행: "bg-destructive/10 text-destructive",
  조치중: "text-foreground",
  완료: "bg-series-1/10 text-series-1",
};

type Tab = "stop" | "priority";

export function StopWorksPage({ openId, onOpen }: { openId: string | null; onOpen: (id: string | null) => void }) {
  const {
    assessments,
    stopWorks,
    priorityActions,
    loading,
    identity,
    createStopWork,
    saveStopWork,
    removeStopWork,
    canStopWork,
    createPriorityAction,
    removePriorityAction,
    canEdit,
  } = useStore();
  const isAdmin = identity.role === "admin";
  const [tab, setTab] = React.useState<Tab>("stop");
  const [q, setQ] = React.useState("");
  const [showFilter, setShowFilter] = React.useState(false);
  const [fStatus, setFStatus] = React.useState("");
  const [deleteStop, setDeleteStop] = React.useState<StopWork | null>(null);
  const [deletePriority, setDeletePriority] = React.useState<PriorityAction | null>(null);
  /** 아직 등록하지 않은 새 문서 — 설문지와 같이 화면에서만 들고 있다 */
  const [stopDraft, setStopDraft] = React.useState<StopWork | null>(null);
  const [priorityDraft, setPriorityDraft] = React.useState<PriorityAction | null>(null);

  /* 반기 실적표 인쇄 — 목록 화면에서만 쓴다 */
  const halves = React.useMemo(() => availableHalves(stopWorks), [stopWorks]);
  const [half, setHalf] = React.useState(halves[0]);
  const [printTick, setPrintTick] = React.useState(0);
  React.useEffect(() => {
    if (printTick > 0) window.print();
  }, [printTick]);

  if (stopDraft) {
    return (
      <StopWorkDetail
        stopWork={stopDraft}
        isNew
        onDone={(saved) => {
          setStopDraft(null);
          if (saved) onOpen(null);
        }}
      />
    );
  }
  if (priorityDraft) {
    return (
      <PriorityActionDetail
        action={priorityDraft}
        isNew
        onDone={(saved) => {
          setPriorityDraft(null);
          if (saved) onOpen(null);
        }}
      />
    );
  }

  const openStop = stopWorks.find((v) => v.id === openId) ?? null;
  if (openId && openStop) return <StopWorkDetail stopWork={openStop} onDone={() => onOpen(null)} />;
  const openPriority = priorityActions.find((v) => v.id === openId) ?? null;
  if (openId && openPriority) return <PriorityActionDetail action={openPriority} onDone={() => onOpen(null)} />;

  const query = q.trim().toLowerCase();
  const stopRows = [...stopWorks]
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .filter((v) => {
      if (fStatus && v.status !== fStatus) return false;
      if (!query) return true;
      return [v.no, v.dept, v.process, v.workName, v.requesterName, v.reason, v.result]
        .some((t) => (t || "").toLowerCase().includes(query));
    });
  const priorityRows = [...priorityActions]
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""))
    .filter((v) => {
      if (fStatus && v.status !== fStatus) return false;
      if (!query) return true;
      return [v.no, v.site, v.rep, v.finding, v.request]
        .some((t) => (t || "").toLowerCase().includes(query));
    });

  const isStop = tab === "stop";
  const empty = isStop ? stopWorks.length === 0 : priorityActions.length === 0;
  const rowsShown = isStop ? stopRows.length : priorityRows.length;

  return (
    <div className="space-y-4">
      <StopWorkTicker />
      <div className="no-print flex flex-nowrap items-center justify-between gap-2 sm:gap-3 [&>*:last-child]:shrink-0">
        <p className="mt-1 min-w-0 flex-1 text-xs leading-snug text-muted-foreground line-clamp-2 sm:text-sm sm:line-clamp-none">
          {isStop
            ? "급박한 위험이 있을 때 근로자가 작업을 멈추고 요청서를 냅니다. 현장에는 작업중지명령서를 인쇄해 붙입니다."
            : "점검에서 중대한 이슈가 확인되면 사업부문에 우선조치를 요청합니다(48시간 이내 처리)."}
        </p>
      </div>

      {/* 탭 + 필터·새로 쓰기 — 한 줄(2026-12-04) */}
      <div className="no-print flex flex-nowrap items-center gap-2">
        <div className="flex rounded-xl bg-muted p-0.5">
          {(
            [
              ["stop", `작업중지`, stopWorks.length],
              ["priority", `우선조치`, priorityActions.length],
            ] as const
          ).map(([key, label, n]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setFStatus("");
              }}
              className={cn(
                "rounded-[0.6rem] px-3 py-1.5 text-sm transition-colors",
                tab === key ? "bg-card font-medium shadow-xs" : "text-muted-foreground hover:text-foreground",
              )}
            >
              {label}<span className="hidden sm:inline"> 요청서</span> ({n})
            </button>
          ))}
        </div>
        <div className="ml-auto flex shrink-0 items-center gap-2">
          <FilterButton open={showFilter} onToggle={() => setShowFilter((v) => !v)} active={!!(q || fStatus)} />
          <Button
            size="icon-lg"
            disabled={isStop ? !canStopWork : !canEdit}
            onClick={() => (isStop ? setStopDraft(createStopWork()) : setPriorityDraft(createPriorityAction()))}
            aria-label={isStop ? "새 작업중지 요청서" : "새 우선조치 요청서"}
            title={
              isStop
                ? canStopWork
                  ? undefined
                  : "작업중지 요청 권한이 없습니다"
                : canEdit
                  ? undefined
                  : "우선조치 요청서는 관리자만 발행합니다"
            }
          >
            <Plus />
          </Button>
        </div>
      </div>

      {/* 필터 — 모바일에서도 한 줄(2026-12-04): 검색이 남는 폭을 쓰고 나머지는 줄어든다 */}
      {showFilter && (
        <div className="no-print flex flex-nowrap items-center gap-1.5 sm:gap-2">
          {!empty && (
            <>
              <Input
                className="h-9 min-w-0 flex-1 sm:max-w-sm sm:flex-none sm:w-80"
                placeholder={isStop ? "검색…" : "검색…"}
                title={isStop ? "접수번호·소속·작업명·요청자·사유 검색" : "발행번호·사업장·확인내용 검색"}
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
              <Select className="h-9 w-auto shrink-0 px-2 text-sm" value={fStatus} onChange={(e) => setFStatus(e.target.value)} aria-label="상태">
                <option value="">상태</option>
                {(isStop ? STOP_STATUSES : PRIORITY_STATUSES).map((st) => (
                  <option key={st} value={st}>
                    {st}
                  </option>
                ))}
              </Select>
            </>
          )}
          {isStop && (
            <>
              <Select className="h-9 w-auto shrink-0 px-2 text-sm" value={half} onChange={(e) => setHalf(e.target.value)} aria-label="실적표 대상 반기">
                {halves.map((h) => (
                  <option key={h} value={h}>
                    {halfLabel(h).slice(2)}
                  </option>
                ))}
              </Select>
              <Button variant="outline" size="icon-lg" className="shrink-0" onClick={() => setPrintTick((t) => t + 1)} aria-label="반기 운영 현황 인쇄" title="작업중지권 운영 현황 (반기 실적표 · 본사 보고용)">
                <Printer />
              </Button>
            </>
          )}
        </div>
      )}

      {!empty && (
        <SummaryChips
          value={fStatus}
          onChange={setFStatus}
          items={[{ key: "", label: "전체", count: isStop ? stopWorks.length : priorityActions.length }, ...(isStop ? STOP_STATUSES : PRIORITY_STATUSES).map((st) => ({ key: st, label: st, count: (isStop ? stopWorks : priorityActions).filter((x) => x.status === st).length, tone: ({ 중지: "red", 발행: "red", 조치중: "amber", 재개: "green", 완료: "green", 중단: "gray" } as const)[st as "중지"] ?? "gray" }))]}
        />
      )}
      <Card className="no-print py-0 shadow-xs">
        <CardContent className="p-0">
          {loading ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : empty ? (
            <EmptyState
              icon={
                isStop ? (
                  <OctagonAlert className="size-6 text-muted-foreground" />
                ) : (
                  <FileWarning className="size-6 text-muted-foreground" />
                )
              }
            >
              {isStop
                ? "접수된 작업중지 요청이 없습니다. 급박한 위험을 발견하면 즉시 작업을 멈추고 요청서를 내세요."
                : "발행한 우선조치 요청서가 없습니다."}
            </EmptyState>
          ) : rowsShown === 0 ? (
            <EmptyState>조건에 맞는 문서가 없습니다.</EmptyState>
          ) : isStop ? (
            <>
            <div className="p-2 md:hidden"><MobileList items={stopRows.map((v) => ({ key: v.id, group: monthGroup(v.date), chips: [{ label: v.status, tone: ({ 중지: "red", 조치중: "amber", 재개: "green", 중단: "gray" } as const)[v.status as "중지"] ?? "gray" }], title: [v.process, v.workName].filter(Boolean).join(" · ") || "(작업명 없음)", sub: [v.dept, v.requesterName, v.reason].filter(Boolean).join(" · "), right: shortDate(v.date), urgent: v.status === "중지", onClick: () => onOpen(v.id) }))} /></div>
            <div className="hidden md:block">
            <TableWrap>
              {/* 최소 폭(64rem)을 푸는 기준은 **뷰포트가 아니라 본문 영역 너비**다(@5xl/main = 64rem).
                  md(768px)로 풀었더니 아이패드에서 사이드바를 뺀 자리가 64rem이 안 되는데도 표가
                  압축돼 머리글이 겹쳤다(실제로 겪은 문제). 컨테이너 기준이면 사이드바를 접었는지까지
                  반영된다. 긴 글이 들어가는 작업명·중지 사유는 잘라내지 않고 줄바꿈한다 */}
              <Table className="min-w-[64rem] table-fixed @5xl/main:min-w-0 [&_:is(th,td)]:px-4">
                <THead>
                  <TR>
                    {/* 폭은 %로 나눈다 — rem 고정폭은 화면이 좁아지면 합이 100%를 넘어
                        마지막 칸이 한 글자씩 세로로 접힌다(실제로 겪은 문제) */}
                    <TH className="w-[8%]">접수번호</TH>
                    <TH className="w-[9%]">작성일</TH>
                    <TH className="w-[12%]">소속(업체)</TH>
                    <TH className="w-[7%]">요청자</TH>
                    <TH className="w-[19%]">작업명</TH>
                    <TH className="w-[23%]">중지 사유</TH>
                    <TH className="w-[6%] text-center">상태</TH>
                    <TH className="w-[8%] text-center">평가표 이관</TH>
                    <TH className="w-[8%]" />
                  </TR>
                </THead>
                <TBody>
                  {stopRows.map((v) => (
                    <TR key={v.id} className="cursor-pointer" onClick={() => onOpen(v.id)}>
                      <TD className="font-medium tabular-nums">{v.no || "-"}</TD>
                      <TD className="tabular-nums">{v.date || "-"}</TD>
                      <TD className="truncate text-muted-foreground">{v.dept || "-"}</TD>
                      <TD className="truncate text-muted-foreground">{v.requesterName || "-"}</TD>
                      <TD className="whitespace-normal break-words">
                        {[v.process, v.workName].filter(Boolean).join(" · ") || "-"}
                      </TD>
                      <TD className="whitespace-normal break-words">{v.reason || "-"}</TD>
                      <TD className="text-center">
                        <Badge variant="outline" className={cn("font-normal", STOP_TONE[v.status])}>
                          {v.status}
                        </Badge>
                      </TD>
                      <TD className="text-center">
                        {inspectionMoved(assessments, v.movedTo) ? (
                          <Badge variant="outline" className="font-normal">
                            이관됨
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TD>
                      <TD className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                        {/* 잠금 — 설문지와 같은 방식. 관리자만 걸고 푼다, 게스트에게는 상태만 보여준다 */}
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!isAdmin}
                          className={v.locked ? "text-foreground" : "text-muted-foreground"}
                          onClick={() => void saveStopWork({ ...v, locked: !v.locked })}
                          aria-label={v.locked ? "잠금 해제" : "잠금"}
                          title={
                            !isAdmin
                              ? v.locked
                                ? "관리자가 잠근 요청서입니다"
                                : "잠금은 관리자만 할 수 있습니다"
                              : v.locked
                                ? "잠금 해제 — 구성원이 다시 고칠 수 있게 합니다"
                                : "잠금 — 구성원이 고치거나 지우지 못하게 합니다"
                          }
                        >
                          {v.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                        </Button>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!canStopWork || (!!v.locked && !isAdmin)}
                          className="text-destructive hover:text-destructive"
                          onClick={() => setDeleteStop(v)}
                          aria-label="삭제"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
            </div>
            </>
          ) : (
            <>
            <div className="p-2 md:hidden"><MobileList items={priorityRows.map((v) => ({ key: v.id, group: monthGroup(v.date), chips: [{ label: v.status, tone: ({ 발행: "red", 조치중: "amber", 완료: "green" } as const)[v.status as "발행"] ?? "gray" }], title: v.finding || "(확인내용 없음)", sub: [v.site, v.dueDate ? `기한 ${shortDate(v.dueDate)}` : ""].filter(Boolean).join(" · "), right: shortDate(v.date), urgent: v.status !== "완료" && !!v.dueDate && v.dueDate < new Date(Date.now() + 9 * 3600e3).toISOString().slice(0, 10), onClick: () => onOpen(v.id) }))} /></div>
            <div className="hidden md:block">
            <TableWrap>
              <Table className="min-w-[64rem] table-fixed @5xl/main:min-w-0 [&_:is(th,td)]:px-4">
                <THead>
                  <TR>
                    <TH className="w-[8%]">발행번호</TH>
                    <TH className="w-[9%]">발행일</TH>
                    <TH className="w-[15%]">사업장명</TH>
                    <TH className="w-[39%]">확인내용</TH>
                    <TH className="w-[9%]">조치기간</TH>
                    <TH className="w-[6%] text-center">상태</TH>
                    <TH className="w-[9%] text-center">평가표 이관</TH>
                    <TH className="w-[5%]" />
                  </TR>
                </THead>
                <TBody>
                  {priorityRows.map((v) => (
                    <TR key={v.id} className="cursor-pointer" onClick={() => onOpen(v.id)}>
                      <TD className="font-medium tabular-nums">{v.no || "-"}</TD>
                      <TD className="tabular-nums">{v.date || "-"}</TD>
                      <TD className="truncate text-muted-foreground">{v.site || "-"}</TD>
                      <TD className="whitespace-normal break-words">{v.finding || "-"}</TD>
                      <TD className="tabular-nums text-muted-foreground">{v.dueDate || "-"}</TD>
                      <TD className="text-center">
                        <Badge variant="outline" className={cn("font-normal", PRIORITY_TONE[v.status])}>
                          {v.status}
                        </Badge>
                      </TD>
                      <TD className="text-center">
                        {inspectionMoved(assessments, v.movedTo) ? (
                          <Badge variant="outline" className="font-normal">
                            이관됨
                          </Badge>
                        ) : (
                          <span className="text-muted-foreground">-</span>
                        )}
                      </TD>
                      <TD onClick={(e) => e.stopPropagation()}>
                        <Button
                          variant="ghost"
                          size="icon-sm"
                          disabled={!canEdit}
                          className="text-destructive hover:text-destructive"
                          onClick={() => setDeletePriority(v)}
                          aria-label="삭제"
                        >
                          <Trash2 className="size-3.5" />
                        </Button>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </TableWrap>
            </div>
            </>
          )}
        </CardContent>
      </Card>

      <Dialog open={!!deleteStop} onClose={() => setDeleteStop(null)}>
        <DialogHeader>
          <DialogTitle>이 작업중지 요청서를 삭제할까요?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {deleteStop?.no || "-"} · {[deleteStop?.process, deleteStop?.workName].filter(Boolean).join(" · ") || "-"} ·{" "}
          {deleteStop?.requesterName || "-"}
          <br />
          삭제하면 되돌릴 수 없습니다. 반기 실적표에서도 빠집니다.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteStop(null)}>
            취소
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (deleteStop) await removeStopWork(deleteStop.id);
              setDeleteStop(null);
            }}
          >
            삭제
          </Button>
        </DialogFooter>
      </Dialog>

      <Dialog open={!!deletePriority} onClose={() => setDeletePriority(null)}>
        <DialogHeader>
          <DialogTitle>이 우선조치 요청서를 삭제할까요?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {deletePriority?.no || "-"} · {deletePriority?.site || "-"}
          <br />
          삭제하면 되돌릴 수 없습니다.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeletePriority(null)}>
            취소
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (deletePriority) await removePriorityAction(deletePriority.id);
              setDeletePriority(null);
            }}
          >
            삭제
          </Button>
        </DialogFooter>
      </Dialog>

      {/* 반기 실적표 — 목록에서 인쇄 버튼을 눌렀을 때만 찍힌다 */}
      {printTick > 0 && <StopWorkReportSheet stopWorks={stopWorks} half={half} />}
    </div>
  );
}

/** 작업중지권 전광판(2026-12-04) — 검정 바탕에 주황 글씨가 왼쪽으로 흐른다. 산업안전보건법 제51·52조 요지 */
function StopWorkTicker() {
  // 설정 › 작업중지권 전광판 문구(비우면 기본 문구)
  const { settings } = useStore();
  const raw = (settings.stopWorkTicker || "").trim() || DEFAULT_STOPWORK_TICKER;
  const unit = raw.split(/\n+/).map((x) => x.trim()).filter(Boolean).join("   ■   ") + "   ■   ";
  // 짧은 문구도 화면 폭을 채우도록 반복한다(끊김 없이 흐르게)
  const TICKER = unit.repeat(Math.max(1, Math.ceil(240 / unit.length)));
  return (
    <div className="sw-ticker no-print" role="marquee" aria-label={TICKER}>
      <style>{`.sw-ticker{background:#000;color:#FF8A00;border-radius:12px;overflow:hidden;white-space:nowrap;font-weight:700;font-size:14px;line-height:1;padding:11px 0;box-shadow:inset 0 0 0 1px #222}
.sw-ticker .sw-track{display:inline-flex;animation:sw-scroll 70s linear infinite;text-shadow:0 0 6px rgba(255,138,0,.55)}
.sw-ticker:hover .sw-track{animation-play-state:paused}
.sw-ticker .sw-track span{white-space:pre}
@keyframes sw-scroll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){.sw-ticker .sw-track{animation-duration:240s}}`}</style>
      <div className="sw-track" aria-hidden="true" style={{ animationDuration: `${Math.round(TICKER.length * 0.14)}s` }}>
        <span>{TICKER}</span>
        <span>{TICKER}</span>
      </div>
    </div>
  );
}
