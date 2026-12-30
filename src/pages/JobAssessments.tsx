/**
 * 위험성평가 — '작업평가' 탭.
 *
 * 정기평가(위험성평가표)가 공정 단위로 한 해 한 장을 쌓는다면, 작업평가는 **작업 한 건마다
 * 한 장**이다. 그래서 목록도 평가일자 내림차순으로 쌓인다.
 *
 * '등록'을 누르면 5단계로 나뉜 작성 화면이 열린다(JobAssessmentDetail).
 */
import * as React from "react";
import { ClipboardPen, Lock, LockOpen, Pencil, Trash2, Users } from "lucide-react";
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
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { JobAssessmentDetail } from "@/pages/JobAssessmentDetail";
import { JobAssessmentPreview } from "@/pages/JobAssessmentPreview";
import {
  jraGrade,
  jraLabel,
  jraScore,
  JOB_TEAMS,
  signedParticipants,
  jobFullySigned,
  type JobAssessment,
} from "@/lib/jobAssessment";
import { cn, formatDateWithDow } from "@/lib/utils";
import { FilterButton, FilterPicked, NewFab, PhoneListHead, type PhoneFilter } from "@/components/phoneList";
import { TabActions } from "@/components/TabActions";
import { SplitDocs, shortDay } from "@/components/splitDocs";
import { useSplit } from "@/components/pageHead";
import { useStore } from "@/store";
import { SIGN_TODO, SignBadge, SignGroupRow, signGroupLabel, unsignedFirst, unsignedPeople, useKeepView, useSignFold } from "@/components/signGroup";
import { MobileList, monthGroup, shortDate } from "@/components/mobileList";

/** JRA 등급별 색 — 목록에서 위험한 작업이 먼저 눈에 띄어야 한다 */
const JRA_TONE: Record<string, string> = {
  "A(고위험)": "bg-[#fbe3e3] text-[#a91f1f]",
  "B(중위험)": "bg-[#fff0c7] text-[#7a4b00]",
  "C(저위험)": "text-muted-foreground",
};

/** PC 2열 목록의 등급 칩 */
const SPLIT_TONE: Record<string, string> = {
  A: "bg-[#fbe3e3] text-[#a91f1f]",
  B: "bg-[#fff0c7] text-[#7a4b00]",
  C: "bg-secondary text-muted-foreground",
};

/** 서명이 남은 사람 수 — 평가자·승인자·참여자·담당자 */
const jobUnsigned = (v: JobAssessment) =>
  unsignedPeople([
    { name: v.evaluator, sign: v.evaluatorSign },
    { name: v.approvedBy, sign: v.approvedBySign },
    ...v.participants.map((p) => ({ name: p.name, sign: p.sign })),
    ...v.rows.filter((r) => r.owner.trim()).map((r) => ({ name: r.owner, sign: r.ownerSign })),
  ]);

export function JobAssessmentsPage({
  openId,
  onOpen,
}: {
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const {
    jobAssessments,
    loading,
    identity,
    canJobAssessment,
    createJobAssessment,
    saveJobAssessment,
    removeJobAssessment,
  } = useStore();
  const isAdmin = identity.role === "admin";
  const [draft, setDraft] = React.useState<JobAssessment | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<JobAssessment | null>(null);
  const [q, setQ] = React.useState("");
  /** 부서 구분 필터 — 다시 누르면 전체로 돌아간다 */
  const [fTeam, setFTeam] = React.useState("");
  /** 연도 구분 — 작업중지권처럼 상단 드롭다운으로 해를 고른다(기본은 전체) */
  const years = [...new Set(jobAssessments.map((v) => (v.date || "").slice(0, 4)).filter(Boolean))].sort((a, b) =>
    b.localeCompare(a),
  );
  const [fYear, setFYear] = React.useState("");
  /** 골라 보기(2026-12-30, 시안 1안) — 서명 · BP 등록 · 위험등급 */
  const [fSign, setFSign] = React.useState("");
  const [fBp, setFBp] = React.useState("");
  const [fLevel, setFLevel] = React.useState("");
  /* BP 안전포털에 연결된 작업평가(2026-11-29) — 상태 열에 'BP' 칩 */
  const [bpLinked, setBpLinked] = React.useState<Set<string>>(new Set());
  React.useEffect(() => {
    fetch("/api/bp-links", { cache: "no-store" }).then((r) => (r.ok ? r.json() : [])).then((ids: unknown) => setBpLinked(new Set(Array.isArray(ids) ? (ids as string[]) : []))).catch(() => undefined);
  }, []);
  /** 행을 클릭하면(openId) 완성본을, '수정'을 누르면(editId) 작성화면을 연다 — 서로 다른 상태다 */
  const [editId, setEditId] = React.useState<string | null>(null);
  const split = useSplit();
  const fold = useSignFold("job", q || fSign || fBp || fLevel || fTeam || fYear);
  const keepView = useKeepView();

  if (draft) {
    return (
      <JobAssessmentDetail
        job={draft}
        isNew
        onDone={(saved) => {
          setDraft(null);
          if (saved) onOpen(split ? draft.id : null);
        }}
      />
    );
  }

  const editing = jobAssessments.find((v) => v.id === editId) ?? null;
  if (editId && editing) {
    return (
      <JobAssessmentDetail
        job={editing}
        onDone={(saved) => {
          setEditId(null);
          if (saved) onOpen(editing.id); // 저장하면 미리보기로 돌아가 바뀐 내용을 바로 확인한다
        }}
      />
    );
  }

  const current = jobAssessments.find((v) => v.id === openId) ?? null;
  if (!split && openId && current) {
    return (
      <JobAssessmentPreview
        job={current}
        canEdit={canJobAssessment}
        onBack={() => onOpen(null)}
        onEdit={() => setEditId(current.id)}
      />
    );
  }

  const query = q.trim().toLowerCase();
  const levelOf = (v: JobAssessment) => (v.jraI === null || v.jraF === null || v.jraP === null ? "none" : jraGrade(jraScore(v))[0]);
  /** 조건마다 그 문서가 어느 버튼에 드는가 */
  const tests = {
    sign: { value: fSign, of: (v: JobAssessment) => (jobFullySigned(v) ? "done" : "todo") },
    bp: { value: fBp, of: (v: JobAssessment) => (bpLinked.has(v.id) ? "on" : "off") },
    level: { value: fLevel, of: levelOf },
    team: { value: fTeam, of: (v: JobAssessment) => v.team },
    year: { value: fYear, of: (v: JobAssessment) => (v.date || "").slice(0, 4) },
  };
  type Test = keyof typeof tests;
  const found = jobAssessments.filter((v) => !query || [v.mainCategory, v.subCategory, v.detailCategory, v.content, v.evaluator].some((t) => (t || "").toLowerCase().includes(query)));
  const passes = (v: JobAssessment, except?: Test) => (Object.keys(tests) as Test[]).every((k) => k === except || !tests[k].value || tests[k].of(v) === tests[k].value);
  const byDate = found.filter((v) => passes(v)).sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  /** 버튼의 건수 — 다른 조건은 그대로 두고 이 버튼을 눌렀을 때 나올 문서 수 */
  const group = (label: string, key: Test, onChange: (v: string) => void, options: { value: string; label: string; name?: string }[]): PhoneFilter => {
    const rest = found.filter((v) => passes(v, key));
    return { label, value: tests[key].value, onChange, options: options.map((o) => ({ ...o, count: rest.filter((v) => tests[key].of(v) === o.value).length })) };
  };
  const filters: PhoneFilter[] = [
    group("서명", "sign", setFSign, [{ value: "todo", label: "미서명" }, { value: "done", label: "완료", name: "서명 완료" }]),
    // 연결 목록을 받지 못했을 때 모두 '미등록'으로 보이지 않게 한다
    ...(bpLinked.size ? [group("BP 등록", "bp", setFBp, [{ value: "on", label: "등록", name: "BP 등록" }, { value: "off", label: "미등록", name: "BP 미등록" }])] : []),
    group("위험등급", "level", setFLevel, [{ value: "A", label: "고위험" }, { value: "B", label: "중위험" }, { value: "C", label: "저위험" }, ...(jobAssessments.some((v) => levelOf(v) === "none") ? [{ value: "none", label: "미입력", name: "등급 미입력" }] : [])]),
    group("팀", "team", setFTeam, JOB_TEAMS.map((t) => ({ value: t, label: t }))),
    group("연도", "year", setFYear, years.map((y) => ({ value: y, label: `${y}년` }))),
  ];
  /** 서명이 남은 문서를 위로 */
  const sorted = unsignedFirst(byDate, jobFullySigned);
  const doneCount = sorted.filter(jobFullySigned).length;
  const groupCount = (done: boolean) => (done ? doneCount : sorted.length - doneCount);

  const newButton = (
          <Button
            disabled={!canJobAssessment}
            onClick={() => setDraft(createJobAssessment())}
            title={canJobAssessment ? "새 작업 위험성평가를 등록합니다" : "등록 권한이 없습니다 (설정 → 게스트 권한)"}
          >
            새 작업평가
          </Button>
  );
  const deleteDialog = (
      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)}>
        <DialogHeader>
          <DialogTitle>이 작업평가를 삭제할까요?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {deleteTarget?.date || "-"} ·{" "}
          {[deleteTarget?.mainCategory, deleteTarget?.subCategory].filter(Boolean).join(" · ") || "-"}
          <br />
          받아 둔 서명 {deleteTarget ? signedParticipants(deleteTarget) : 0}건도 함께 사라집니다. 되돌릴 수 없습니다.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            취소
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (deleteTarget) await removeJobAssessment(deleteTarget.id);
              setDeleteTarget(null);
            }}
          >
            삭제
          </Button>
        </DialogFooter>
      </Dialog>
  );

  /* PC 2열 — 왼쪽 목록, 오른쪽 고른 문서의 원본 서식 */
  if (split && jobAssessments.length > 0) {
    const view = keepView(sorted, openId);
    return (
      <>
        <TabActions>{newButton}</TabActions>
        <SplitDocs
          fold={fold}
          items={sorted.map((v) => {
            const grade = jraGrade(jraScore(v));
            const none = v.jraI === null || v.jraF === null || v.jraP === null;
            return {
              id: v.id,
              title: v.content || "(작업내용 없음)",
              sub: [shortDay(v.date), v.mainCategory, v.team].filter(Boolean).join(" · "),
              chip: none ? { label: "JRA 미입력", className: "bg-secondary text-muted-foreground" } : { label: `${grade[0]} ${jraScore(v)}점`, className: SPLIT_TONE[grade[0]] },
              bp: bpLinked.has(v.id),
              left: jobUnsigned(v),
              done: jobFullySigned(v),
            };
          })}
          selected={view?.id ?? null}
          onSelect={onOpen}
          pick={filters}
          query={q}
          onQuery={setQ}
          placeholder="작업 찾기"
          empty="조건에 맞는 작업평가가 없습니다."
        >
          {view && (
            <JobAssessmentPreview
              key={view.id}
              job={view}
              canEdit={canJobAssessment}
              onBack={() => undefined}
              onEdit={() => {
                onOpen(view.id);
                setEditId(view.id);
              }}
              split={{
                locked: !!view.locked,
                canLock: isAdmin,
                onLock: () => void saveJobAssessment({ ...view, locked: !view.locked }),
                canDelete: canJobAssessment && (!view.locked || isAdmin),
                onDelete: () => setDeleteTarget(view),
              }}
            />
          )}
        </SplitDocs>
        {deleteDialog}
      </>
    );
  }

  return (
    <div className="space-y-4">
      <TabActions>
          {newButton}
      </TabActions>
      <PhoneListHead query={q} onQuery={setQ} placeholder="분류·내용·평가자 검색" shown={sorted.length} filters={filters} />

      {jobAssessments.length > 0 && (
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <FilterButton filters={filters} shown={sorted.length} />
          <Input
            type="search" className="min-w-40 flex-1 md:max-w-sm"
            placeholder="분류·내용·평가자 검색…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
          <FilterPicked filters={filters} shown={sorted.length} className="w-full" />
        </div>
      )}

      <Card className="py-0 max-md:overflow-visible max-md:rounded-none max-md:bg-transparent max-md:border-0">
        <CardContent className="p-0">
          {loading && !jobAssessments.length ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : jobAssessments.length === 0 ? (
            <EmptyState icon={<ClipboardPen className="size-6 text-muted-foreground" />}>
              {canJobAssessment ? "등록된 작업평가가 없습니다. 새로 만들어 주세요." : "등록된 작업평가가 없습니다."}
            </EmptyState>
          ) : sorted.length === 0 ? (
            <EmptyState icon={<ClipboardPen className="size-6 text-muted-foreground" />}>
              조건에 맞는 작업평가가 없습니다.
            </EmptyState>
          ) : (
            <>
            <div className="md:hidden"><MobileList items={sorted.map((v) => { const done = jobFullySigned(v); return { key: v.id, group: signGroupLabel(done, groupCount(done)), groupClass: done ? undefined : SIGN_TODO, groupOpen: fold.isOpen(done), onGroup: () => fold.toggle(done), month: monthGroup(v.date), badge: <SignBadge done={done} left={jobUnsigned(v)} />, chips: [{ label: jraGrade(jraScore(v)) || "JRA", tone: "gray" as const }, ...(bpLinked.has(v.id) ? [{ label: "BP", tone: "bp" as const }] : [])], title: v.content || "(작업내용 없음)", sub: [v.team, v.evaluator].filter(Boolean).join(" · "), right: shortDate(v.date), onClick: () => onOpen(v.id) } })} /></div>
            <div className="hidden md:block">
            <TableWrap>
              <Table className="min-w-[40rem] [&_:is(th,td)]:px-2">
                <THead>
                  <TR>
                    <TH className="w-24">평가일자</TH>
                    <TH className="w-16">구분</TH>
                    <TH className="w-24 text-center">분류</TH>
                    {/* 태블릿 세로모드(768px)까지는 기본 폭(대략 64px)의 3배(192px)로 넓힌다 —
                        태블릿 가로·데스크톱(1024px 이상)에서는 원래대로 자동 폭 */}
                    <TH className="min-w-48 lg:min-w-0">작업내용</TH>
                    <TH className="w-24 text-center">JRA</TH>
                    <TH className="w-20">평가자</TH>
                    <TH className="w-20 text-center">서명</TH>
                    <TH className="w-24 text-center">상태</TH>
                    {/* 잠금 + 삭제 두 버튼이 들어간다 */}
                    <TH className="w-20" />
                  </TR>
                </THead>
                <TBody>
                  {sorted.map((v, i) => {
                    const grade = jraGrade(jraScore(v));
                    const signed = signedParticipants(v);
                    return (
                      <React.Fragment key={v.id}>
                      {(i === 0 || jobFullySigned(sorted[i - 1]) !== jobFullySigned(v)) && <SignGroupRow done={jobFullySigned(v)} count={groupCount(jobFullySigned(v))} span={9} fold={fold} />}
                      {fold.isOpen(jobFullySigned(v)) && <TR className={cn("cursor-pointer", !jobFullySigned(v) && "unsigned-row")} onClick={() => onOpen(v.id)}>
                        <TD className="tabular-nums font-medium">{v.date ? formatDateWithDow(v.date) : "-"}</TD>
                        <TD className="text-muted-foreground">{v.team || "-"}</TD>
                        <TD className="text-center text-muted-foreground">
                          <div className="flex flex-col items-center leading-tight">
                            <span className="whitespace-nowrap">{v.mainCategory || "-"}</span>
                            <span className="whitespace-nowrap">{v.subCategory || "-"}</span>
                            <span className="whitespace-nowrap">{v.detailCategory || "-"}</span>
                          </div>
                        </TD>
                        <TD className="whitespace-normal">{v.content || "-"}</TD>
                        <TD className="text-center">
                          <Badge variant="outline" className={cn(JRA_TONE[grade])}>
                            {jraLabel(v)}
                          </Badge>
                        </TD>
                        <TD>{v.evaluator || "-"}</TD>
                        <TD className="text-center">
                          {v.participants.length === 0 ? (
                            <span className="text-muted-foreground">-</span>
                          ) : (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 tabular-nums",
                                signed === v.participants.length ? "text-series-1" : "text-muted-foreground",
                              )}
                            >
                              <Users className="size-3.5" />
                              {signed}/{v.participants.length}
                            </span>
                          )}
                        </TD>
                        <TD className="text-center">
                          {v.approvedBySign ? (
                            <Badge className="bg-[#ddf6ec] text-[#0a6b4b]">승인</Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              대기
                            </Badge>
                          )}
                          {bpLinked.has(v.id) && (
                            <Badge className="ml-1 bg-emerald-600 font-semibold text-white" title="BP 안전포털 작업에 연결됨">BP</Badge>
                          )}
                        </TD>
                        <TD className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={!canJobAssessment || (v.locked && !isAdmin)}
                            onClick={() => setEditId(v.id)}
                            aria-label="수정"
                            title={
                              !canJobAssessment
                                ? "수정 권한이 없습니다 (설정 → 게스트 권한)"
                                : v.locked && !isAdmin
                                  ? "잠긴 문서입니다 — 서명 접수가 끝나면 저절로 잠깁니다"
                                  : "작성화면에서 고칩니다"
                            }
                          >
                            <Pencil className="size-3.5" />
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={!isAdmin}
                            className={v.locked ? "text-foreground" : "text-muted-foreground"}
                            onClick={() => void saveJobAssessment({ ...v, locked: !v.locked })}
                            aria-label={v.locked ? "잠금 해제" : "잠금"}
                            title={
                              !isAdmin
                                ? v.locked
                                  ? "잠긴 문서입니다 — 서명 접수가 끝나면 저절로 잠깁니다"
                                  : "잠금은 관리자만 할 수 있습니다"
                                : v.locked
                                  ? "잠금 해제 — 다시 서명을 받을 수 있게 합니다"
                                  : "잠금 — 더 이상 고치거나 서명하지 못하게 합니다"
                            }
                          >
                            {v.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}
                          </Button>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={!canJobAssessment || (v.locked && !isAdmin)}
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteTarget(v)}
                            aria-label="삭제"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </TD>
                      </TR>}
                      </React.Fragment>
                    );
                  })}
                </TBody>
              </Table>
            </TableWrap>
            </div>
            </>
          )}
        </CardContent>
      </Card>
      <NewFab label="새 작업평가" disabled={!canJobAssessment} onClick={() => setDraft(createJobAssessment())} />

      {deleteDialog}
    </div>
  );
}
