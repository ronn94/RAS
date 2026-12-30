/**
 * 상시평가 — 'TBM' 서브탭.
 *
 * 작업평가 목록과 같은 얼개다: 연도 드롭다운 + 부서 토글로 거르고, 행을 누르면
 * 완성본 미리보기가 열리며, 고칠 때만 '수정'으로 작성화면에 들어간다.
 * TBM은 하루에도 여러 건 나올 수 있어 발행 수를 제한하지 않는다.
 */
import * as React from "react";
import { ClipboardList, Lock, LockOpen, Pencil, Trash2, Users } from "lucide-react";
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
import { TbmDetail } from "@/pages/TbmDetail";
import { TbmPreview } from "@/pages/TbmPreview";
import { JOB_TEAMS } from "@/lib/jobAssessment";
import { signedTbmParticipants, tbmFullySigned, tbmSignTally, tbmWorkLine, type Tbm } from "@/lib/routine";
import { cn, formatDateWithDow } from "@/lib/utils";
import { NewFab, PhoneListHead } from "@/components/phoneList";
import { TabActions } from "@/components/TabActions";
import { MobileList, monthGroup, shortDate } from "@/components/mobileList";
import { SplitDocs, shortDay } from "@/components/splitDocs";
import { useSplit } from "@/components/pageHead";
import { useStore } from "@/store";
import { SIGN_TODO, SignBadge, SignGroupRow, signGroupLabel, unsignedFirst, unsignedPeople, useKeepView, useSignFold } from "@/components/signGroup";

/** 서명이 남은 사람 수 — 리더·참석자 */
const tbmUnsigned = (v: Tbm) => unsignedPeople([{ name: v.leaderName, sign: v.leaderSign }, ...v.participants]);

export function TbmsPage({ openId, onOpen }: { openId: string | null; onOpen: (id: string | null) => void }) {
  const { routines, loading, identity, canRoutine, createTbm, saveRoutine, removeRoutine } = useStore();
  const isAdmin = identity.role === "admin";
  const [draft, setDraft] = React.useState<Tbm | null>(null);
  const [deleteTarget, setDeleteTarget] = React.useState<Tbm | null>(null);
  const [q, setQ] = React.useState("");
  const [fTeam, setFTeam] = React.useState("");
  const [fYear, setFYear] = React.useState("");
  /** 행을 누르면(openId) 완성본을, '수정'을 누르면(editId) 작성화면을 연다 */
  const [editId, setEditId] = React.useState<string | null>(null);
  const split = useSplit();
  const fold = useSignFold("tbm", q);
  const keepView = useKeepView();

  const tbms = React.useMemo(() => routines.filter((v) => v.kind === "tbm"), [routines]);
  const years = [...new Set(tbms.map((v) => (v.date || "").slice(0, 4)).filter(Boolean))].sort((a, b) =>
    b.localeCompare(a),
  );

  if (draft) {
    return (
      <TbmDetail
        tbm={draft}
        isNew
        onDone={(saved) => {
          setDraft(null);
          if (saved) onOpen(split ? draft.id : null);
        }}
      />
    );
  }

  const editing = tbms.find((v) => v.id === editId) ?? null;
  if (editId && editing) {
    return (
      <TbmDetail
        tbm={editing}
        onDone={(saved) => {
          setEditId(null);
          if (saved) onOpen(editing.id); // 저장하면 미리보기로 돌아가 바뀐 내용을 바로 확인한다
        }}
      />
    );
  }

  const current = tbms.find((v) => v.id === openId) ?? null;
  if (!split && openId && current) {
    return (
      <TbmPreview
        tbm={current}
        canEdit={canRoutine}
        onBack={() => onOpen(null)}
        onEdit={() => setEditId(current.id)}
      />
    );
  }

  const query = q.trim().toLowerCase();
  const byDate = [...tbms]
    .sort((a, b) => `${b.date} ${b.time}`.localeCompare(`${a.date} ${a.time}`))
    .filter((v) => {
      if (fYear && !(v.date || "").startsWith(fYear)) return false;
      if (fTeam && v.team !== fTeam) return false;
      if (!query) return true;
      return [v.location, v.otherLocation, tbmWorkLine(v), v.leaderName].some((t) =>
        (t || "").toLowerCase().includes(query),
      );
    });
  /** 서명이 남은 문서를 위로 */
  const sorted = unsignedFirst(byDate, tbmFullySigned);
  const doneCount = sorted.filter(tbmFullySigned).length;
  const groupCount = (done: boolean) => (done ? doneCount : sorted.length - doneCount);

  const newButton = (
          <Button
            disabled={!canRoutine}
            onClick={() => setDraft(createTbm())}
            title={canRoutine ? "새 TBM을 등록합니다" : "등록 권한이 없습니다 (설정 → 게스트 권한)"}
          >
            새 TBM
          </Button>
  );
  const deleteDialog = (
      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)}>
        <DialogHeader>
          <DialogTitle>이 TBM을 삭제할까요?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {deleteTarget?.date || "-"} {deleteTarget?.time} · {deleteTarget ? tbmWorkLine(deleteTarget) || "-" : "-"}
          <br />
          받아 둔 서명 {deleteTarget ? signedTbmParticipants(deleteTarget) : 0}건도 함께 사라집니다. 되돌릴 수 없습니다.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            취소
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (deleteTarget) await removeRoutine(deleteTarget.id);
              setDeleteTarget(null);
            }}
          >
            삭제
          </Button>
        </DialogFooter>
      </Dialog>
  );

  /* PC 2열 — 왼쪽 목록, 오른쪽 고른 문서의 원본 서식 */
  if (split && tbms.length > 0) {
    const view = keepView(sorted, openId);
    return (
      <>
        <TabActions>{newButton}</TabActions>
        <SplitDocs
          fold={fold}
          items={sorted.map((v) => {
            return {
              id: v.id,
              title: tbmWorkLine(v) || "(작업내용 없음)",
              sub: [shortDay(v.date), v.location === "기타" ? v.otherLocation || "기타" : v.location, v.team].filter(Boolean).join(" · "),
              left: tbmUnsigned(v),
              done: tbmFullySigned(v),
            };
          })}
          selected={view?.id ?? null}
          onSelect={onOpen}
          filters={[
            { label: "팀", value: fTeam, onChange: setFTeam, all: "팀 전체", options: JOB_TEAMS.map((t) => ({ value: t, label: `${t} ${tbms.filter((v) => v.team === t && (!fYear || (v.date || "").startsWith(fYear))).length}` })) },
            { label: "연도", value: fYear, onChange: setFYear, all: "연도 전체", options: years.map((y) => ({ value: y, label: `${y}년` })) },
          ]}
          query={q}
          onQuery={setQ}
          placeholder="TBM 찾기"
          empty="조건에 맞는 TBM이 없습니다."
        >
          {view && (
            <TbmPreview
              key={view.id}
              tbm={view}
              canEdit={canRoutine}
              onBack={() => undefined}
              onEdit={() => {
                onOpen(view.id);
                setEditId(view.id);
              }}
              split={{
                locked: !!view.locked,
                canLock: isAdmin,
                onLock: () => void saveRoutine({ ...view, locked: !view.locked }),
                canDelete: canRoutine && (!view.locked || isAdmin),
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
      <PhoneListHead query={q} onQuery={setQ} placeholder="장소·작업내용·리더 검색" shown={sorted.length} filters={[{ label: "팀", value: fTeam, onChange: setFTeam, options: JOB_TEAMS.map((t) => ({ value: t, label: t, count: tbms.filter((v) => v.team === t && (!fYear || (v.date || "").startsWith(fYear))).length })) }, { label: "연도", value: fYear, onChange: setFYear, options: years.map((y) => ({ value: y, label: `${y}년` })) }]} />

      {tbms.length > 0 && (
        <div className="hidden flex-wrap items-center gap-2 md:flex">
          <div className="no-scrollbar flex gap-1.5 max-md:-mx-4 max-md:w-screen max-md:overflow-x-auto max-md:px-4 [&>button]:shrink-0">
            {JOB_TEAMS.map((t) => (
              <button
                key={t}
                type="button"
                onClick={() => setFTeam((cur) => (cur === t ? "" : t))}
                className={cn(
                  "h-11 rounded-full border px-3.5 text-sm font-bold transition-colors md:h-10",
                  fTeam === t
                    ? "border-ink bg-ink text-white"
                    : "border-field bg-background hover:bg-muted",
                )}
              >
                {t} <span className="tabular-nums opacity-70">{tbms.filter((v) => v.team === t && (!fYear || (v.date || "").startsWith(fYear))).length}</span>
              </button>
            ))}
          </div>
          {years.length > 0 && (
            <Select  value={fYear} onChange={(e) => setFYear(e.target.value)}>
              <option value="">연도 전체</option>
              {years.map((y) => (
                <option key={y} value={y}>
                  {y}년
                </option>
              ))}
            </Select>
          )}
          <Input
            type="search" className="min-w-40 flex-1 md:max-w-sm"
            placeholder="장소·작업내용·리더 검색…"
            value={q}
            onChange={(e) => setQ(e.target.value)}
          />
        </div>
      )}

      <Card className="py-0 max-md:overflow-visible max-md:rounded-none max-md:bg-transparent max-md:border-0">
        <CardContent className="p-0">
          {loading && !routines.length ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : tbms.length === 0 ? (
            <EmptyState icon={<ClipboardList className="size-6 text-muted-foreground" />}>
              {canRoutine ? "등록된 TBM이 없습니다. ‘+’로 시작하세요." : "등록된 TBM이 없습니다."}
            </EmptyState>
          ) : sorted.length === 0 ? (
            <EmptyState icon={<ClipboardList className="size-6 text-muted-foreground" />}>
              조건에 맞는 TBM이 없습니다.
            </EmptyState>
          ) : (
            <>
            <div className="md:hidden"><MobileList items={sorted.map((v) => { const done = tbmFullySigned(v); return { key: v.id, group: signGroupLabel(done, groupCount(done)), groupClass: done ? undefined : SIGN_TODO, groupOpen: fold.isOpen(done), onGroup: () => fold.toggle(done), month: monthGroup(v.date), badge: <SignBadge done={done} left={tbmUnsigned(v)} />, title: tbmWorkLine(v) || "(작업내용 없음)", sub: [v.team, v.location === "기타" ? v.otherLocation || "기타" : v.location, v.leaderName].filter(Boolean).join(" · "), right: shortDate(v.date), onClick: () => onOpen(v.id) } })} /></div>
            <div className="hidden md:block">
            <TableWrap>
              <Table className="min-w-[40rem] [&_:is(th,td)]:px-2">
                <THead>
                  <TR>
                    <TH className="w-24">일자</TH>
                    <TH className="w-14">시각</TH>
                    <TH className="w-16">구분</TH>
                    <TH className="w-28">장소</TH>
                    <TH className="min-w-48 sm:min-w-0">작업내용</TH>
                    <TH className="w-20">리더</TH>
                    <TH className="w-20 text-center">서명</TH>
                    <TH className="w-16 text-center">상태</TH>
                    {/* 수정 · 잠금 · 삭제 */}
                    <TH className="w-20" />
                  </TR>
                </THead>
                <TBody>
                  {sorted.map((v, i) => {
                    const { signed, total } = tbmSignTally(v);
                    const done = tbmFullySigned(v);
                    return (
                      <React.Fragment key={v.id}>
                      {(i === 0 || tbmFullySigned(sorted[i - 1]) !== tbmFullySigned(v)) && <SignGroupRow done={tbmFullySigned(v)} count={groupCount(tbmFullySigned(v))} span={9} fold={fold} />}
                      {fold.isOpen(tbmFullySigned(v)) && <TR className={cn("cursor-pointer", !done && "unsigned-row")} onClick={() => onOpen(v.id)}>
                        <TD className="tabular-nums font-medium">{v.date ? formatDateWithDow(v.date) : "-"}</TD>
                        <TD className="tabular-nums text-muted-foreground">{v.time || "-"}</TD>
                        <TD className="text-muted-foreground">{v.team || "-"}</TD>
                        <TD className="text-muted-foreground">
                          {v.location === "기타" ? v.otherLocation || "기타" : v.location || "-"}
                        </TD>
                        <TD>{tbmWorkLine(v) || "-"}</TD>
                        <TD>{v.leaderName || "-"}</TD>
                        <TD className="text-center">
                          {total === 0 ? (
                            <span className="text-muted-foreground">-</span>
                          ) : (
                            <span
                              className={cn(
                                "inline-flex items-center gap-1 tabular-nums",
                                signed === total ? "text-series-1" : "text-muted-foreground",
                              )}
                            >
                              <Users className="size-3.5" />
                              {signed}/{total}
                            </span>
                          )}
                        </TD>
                        <TD className="text-center">
                          {done ? (
                            <Badge className="bg-[#ddf6ec] text-[#0a6b4b]">완료</Badge>
                          ) : (
                            <Badge variant="outline" className="text-muted-foreground">
                              진행
                            </Badge>
                          )}
                        </TD>
                        <TD className="whitespace-nowrap" onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={!canRoutine || (v.locked && !isAdmin)}
                            onClick={() => setEditId(v.id)}
                            aria-label="수정"
                            title={
                              !canRoutine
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
                            onClick={() => void saveRoutine({ ...v, locked: !v.locked })}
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
                            disabled={!canRoutine || (v.locked && !isAdmin)}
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
      <NewFab label="새 TBM" disabled={!canRoutine} onClick={() => setDraft(createTbm())} />

      {deleteDialog}
    </div>
  );
}
