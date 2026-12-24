import * as React from "react";
import { EllipsisVertical, FileSpreadsheet, FileUp, Trash2 } from "lucide-react";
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
} from "@/components/ui";
import { AssessmentDetail } from "@/pages/AssessmentDetail";
import { importAssessment } from "@/lib/excel";
import { isHighRisk } from "@/lib/risk";
import type { Assessment } from "@/lib/types";
import { TabActions } from "@/components/TabActions";
import { useStore } from "@/store";
import { shortDate } from "@/components/mobileList";
import { ProgressBar } from "@/components/pageHead";
import { Popup } from "@/components/shell";

export function AssessmentsPage({
  openId,
  focusRow,
  onOpen,
}: {
  openId: string | null;
  /** 대시보드에서 항목을 눌러 들어왔을 때 바로 펼칠 줄 */
  focusRow?: string | null;
  onOpen: (id: string | null) => void;
}) {
  const { assessments, loading, createAssessment, saveAssessment, removeAssessment, canEdit, canDelete } = useStore();
  const [deleteTarget, setDeleteTarget] = React.useState<Assessment | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const [q, setQ] = React.useState("");
  /** 개선이 덜 된 공정부터, 같으면 공정순번대로 — '남은 항목'은 대시보드와 같이 조치상태로 센다 */
  const list = assessments
    .filter((a) => !q.trim() || `${a.facility} ${a.process}`.toLowerCase().includes(q.trim().toLowerCase()))
    .map((a) => {
      const left = a.rows.filter((r) => r.status !== "개선완료").length;
      return { a, left, high: a.rows.filter(isHighRisk).length, pct: a.rows.length ? Math.floor(((a.rows.length - left) / a.rows.length) * 100) : 0 };
    })
    .sort((x, y) => y.left - x.left || x.a.processNo - y.a.processNo);
  const facilities = new Set(assessments.map((a) => a.facility));
  const leftBadge = (n: number, total: number) =>
    !total ? <Badge variant="secondary">항목 없음</Badge> : n ? <Badge className="bg-[#fbe3e3] text-[#a91f1f]">{n}건 남음</Badge> : <Badge className="bg-[#ddf5ea] text-[#0a6b4b]">개선 완료</Badge>;

  const current = assessments.find((a) => a.id === openId) ?? null;
  if (openId && current) return <AssessmentDetail key={current.id} assessment={current} focusRow={focusRow} onBack={() => onOpen(null)} />;

  const handleImport = async (file: File) => {
    try {
      const a = await importAssessment(file);
      await saveAssessment(a);
      onOpen(a.id);
    } catch (e) {
      alert(`엑셀을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <div className="space-y-4">
      <TabActions>
          <input
            ref={fileRef}
            type="file"
            accept=".xlsx,.xls"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) void handleImport(f);
              e.target.value = "";
            }}
          />
          <Input type="search" className="min-w-0 flex-1 md:w-60 md:flex-none" placeholder="공정 이름 찾기" aria-label="공정 이름 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
          <Button
            variant="outline"
            className="max-md:w-11 max-md:px-0"
            disabled={!canEdit}
            onClick={() => fileRef.current?.click()}
            aria-label="엑셀 가져오기"
            title={canEdit ? undefined : "보기 전용 계정입니다"}
          >
            <FileUp className="md:hidden" />
            <span className="max-md:hidden">엑셀 가져오기</span>
          </Button>
          <Button
            disabled={!canEdit}
            onClick={async () => {
              const a = await createAssessment();
              onOpen(a.id);
            }}
            title={canEdit ? undefined : "보기 전용 계정입니다"}
          >
            새 평가표
          </Button>
      </TabActions>

      {list.length === 0 ? (
        <Card className="py-0">
          {loading && !assessments.length ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : (
            <EmptyState icon={<FileSpreadsheet className="size-6 text-muted-foreground" />}>
              {assessments.length ? "찾는 공정이 없습니다." : "등록된 평가표가 없습니다. ‘새 평가표’를 만들거나 기존 엑셀을 가져오세요."}
            </EmptyState>
          )}
        </Card>
      ) : (
        <>
          <div className="space-y-2.5 md:hidden">
            {list.map(({ a, left, high, pct }) => (
              <button key={a.id} type="button" onClick={() => onOpen(a.id)} className="block w-full space-y-2 rounded-2xl bg-card px-4 py-3 text-left ring-1 ring-border active:bg-muted">
                <span className="flex items-center gap-2">
                  <b className="min-w-0 flex-1 truncate text-base">{a.process || a.facility || "(공정명 없음)"}</b>
                  {leftBadge(left, a.rows.length)}
                </span>
                <span className="flex items-center gap-3 text-xs text-muted-foreground">
                  <ProgressBar value={pct} className="flex-1" />
                  <span className="min-w-[104px] text-right tabular-nums">항목 {a.rows.length} · 고위험 {high}</span>
                </span>
              </button>
            ))}
          </div>
          {/* 줄 끝 ⋮ 메뉴가 표 밖으로 펼쳐져야 해서 overflow를 자르지 않는다 */}
          <Card className="hidden overflow-visible py-0 md:block">
            <CardContent className="p-0">
              <Table className="[&_:is(th,td)]:px-3.5">
                <THead>
                  <TR className="hover:bg-transparent">
                    <TH className="w-14 text-center">순번</TH>
                    <TH>공정</TH>
                    <TH className="w-24 text-right">평가 항목</TH>
                    <TH className="w-20 text-right">고위험군</TH>
                    <TH className="w-[26%] pl-8!">개선 진행</TH>
                    <TH className="w-28">남은 항목</TH>
                    <TH className="w-20">평가일</TH>
                    <TH className="w-14" />
                  </TR>
                </THead>
                <TBody>
                  {list.map(({ a, left, high, pct }) => (
                    <TR key={a.id} className="h-[58px] cursor-pointer" onClick={() => onOpen(a.id)}>
                      <TD className="text-center text-muted-foreground tabular-nums">{a.processNo}</TD>
                      <TD>
                        <button type="button" className="text-left text-base font-bold">{a.process || "(공정명 없음)"}</button>
                        {facilities.size > 1 && <span className="block text-xs text-muted-foreground">{a.facility}</span>}
                      </TD>
                      <TD className="text-right text-[15px] tabular-nums">{a.rows.length}</TD>
                      <TD className={`text-right text-[15px] font-bold tabular-nums ${high ? "text-[#a91f1f]" : "text-muted-foreground"}`}>{high}</TD>
                      <TD className="pl-8!">
                        <span className="flex items-center gap-3">
                          <ProgressBar value={pct} className="flex-1" />
                          <b className="w-11 text-right tabular-nums">{a.rows.length ? `${pct}%` : "-"}</b>
                        </span>
                      </TD>
                      <TD>{leftBadge(left, a.rows.length)}</TD>
                      <TD className="text-muted-foreground tabular-nums" title={a.date}>{shortDate(a.date) || "-"}</TD>
                      <TD className="px-1!" onClick={(e) => e.stopPropagation()}>
                        <Popup label={`${a.process} 더보기`} className="w-40" triggerClassName="grid size-10 place-content-center rounded-[10px] text-muted-foreground hover:bg-muted" trigger={<EllipsisVertical className="size-5" />}>
                          {(close) => (
                            <button type="button" disabled={!canDelete} title={canDelete ? undefined : "삭제 권한이 없습니다"} onClick={() => { close(); setDeleteTarget(a); }} className="flex h-10 w-full items-center gap-2.5 rounded-lg px-3 text-sm font-medium text-destructive hover:bg-muted disabled:opacity-50">
                              <Trash2 className="size-4" />삭제
                            </button>
                          )}
                        </Popup>
                      </TD>
                    </TR>
                  ))}
                </TBody>
              </Table>
            </CardContent>
          </Card>
        </>
      )}

      <Dialog open={!!deleteTarget} onClose={() => setDeleteTarget(null)}>
        <DialogHeader>
          <DialogTitle>평가표를 삭제할까요?</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          {deleteTarget?.facility || "-"} · {deleteTarget?.process || "-"} ({deleteTarget?.rows.length ?? 0}건)
          <br />
          삭제하면 되돌릴 수 없습니다.
        </p>
        <DialogFooter>
          <Button variant="outline" onClick={() => setDeleteTarget(null)}>
            취소
          </Button>
          <Button
            variant="destructive"
            onClick={async () => {
              if (deleteTarget) await removeAssessment(deleteTarget.id);
              setDeleteTarget(null);
            }}
          >
            삭제
          </Button>
        </DialogFooter>
      </Dialog>
    </div>
  );
}
