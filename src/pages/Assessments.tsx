import * as React from "react";
import { FileSpreadsheet, FileUp, Plus, Trash2 } from "lucide-react";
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
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
  TableWrap,
} from "@/components/ui";
import { AssessmentDetail } from "@/pages/AssessmentDetail";
import { importAssessment } from "@/lib/excel";
import { isHighRisk } from "@/lib/risk";
import type { Assessment } from "@/lib/types";
import { TabActions } from "@/components/TabActions";
import { useStore } from "@/store";
import { MobileList, shortDate } from "@/components/mobileList";

/** 대상시설·공정명·평가일시·항목·고위험군·개선완료 — 폭을 균등하게 나눠 쓰는 6칸 */
const EVEN_COL = "w-[calc((100%-9rem)/6)]";

export function AssessmentsPage({
  openId,
  onOpen,
}: {
  openId: string | null;
  onOpen: (id: string | null) => void;
}) {
  const { assessments, loading, createAssessment, saveAssessment, removeAssessment, canEdit, canDelete } = useStore();
  const [deleteTarget, setDeleteTarget] = React.useState<Assessment | null>(null);
  const fileRef = React.useRef<HTMLInputElement>(null);

  const sorted = [...assessments].sort((a, b) => a.processNo - b.processNo);

  const current = assessments.find((a) => a.id === openId) ?? null;
  if (openId && current) return <AssessmentDetail assessment={current} onBack={() => onOpen(null)} />;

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
          <Button
            variant="outline"
            size="icon-lg"
            disabled={!canEdit}
            onClick={() => fileRef.current?.click()}
            aria-label="엑셀 가져오기"
            title={canEdit ? undefined : "보기 전용 계정입니다"}
          >
            <FileUp />
          </Button>
          <Button
            size="icon-lg"
            disabled={!canEdit}
            onClick={async () => {
              const a = await createAssessment();
              onOpen(a.id);
            }}
            aria-label="새 평가표"
            title={canEdit ? undefined : "보기 전용 계정입니다"}
          >
            <Plus />
          </Button>
      </TabActions>

      <Card className="py-0 shadow-xs">
        <CardContent className="p-0">
          {loading ? (
            <EmptyState>불러오는 중…</EmptyState>
          ) : assessments.length === 0 ? (
            <EmptyState icon={<FileSpreadsheet className="size-6 text-muted-foreground" />}>
              등록된 평가표가 없습니다. &lsquo;새 평가표&rsquo;를 만들거나 기존 엑셀을 가져오세요.
            </EmptyState>
          ) : (
            <>
            <div className="p-2 md:hidden"><MobileList items={sorted.map((a) => { const high = a.rows.filter(isHighRisk).length; const done = a.rows.filter((r) => !!r.improveDate).length; return { key: a.id, chips: high ? [{ label: `고위험 ${high}`, tone: "red" as const }] : [], title: a.process || a.facility || "(공정명 없음)", sub: [a.facility, `항목 ${a.rows.length}`, `개선 ${a.rows.length ? Math.round((done / a.rows.length) * 100) : 0}%`].filter(Boolean).join(" · "), right: shortDate(a.date), urgent: high > 0 && done < a.rows.length, onClick: () => onOpen(a.id) } })} /></div>
            <div className="hidden md:block">
            <TableWrap>
              {/* 대상시설~개선완료 6칸은 같은 너비로 나눈다(양끝 공정순번 5rem·삭제 4rem을 뺀 나머지를 6등분) */}
              <Table className="table-fixed min-w-[56rem] [&_:is(th,td)]:px-4">
                <THead>
                  <TR>
                    <TH className="w-20 text-center">공정순번</TH>
                    <TH className={EVEN_COL}>대상시설</TH>
                    <TH className={EVEN_COL}>공정명</TH>
                    <TH className={EVEN_COL}>평가일시</TH>
                    <TH className={`${EVEN_COL} text-right`}>항목</TH>
                    <TH className={`${EVEN_COL} text-right`}>고위험군</TH>
                    <TH className={`${EVEN_COL} text-center`}>개선완료</TH>
                    <TH className="w-16" />
                  </TR>
                </THead>
                <TBody>
                  {sorted.map((a) => {
                    const high = a.rows.filter(isHighRisk);
                    // 분모: 공정 전체 등록건수 · 분자: 개선일자가 등록된 건수(실제 개선 완료)
                    const completed = a.rows.filter((r) => !!r.improveDate).length;
                    const completedPct = a.rows.length ? Math.round((completed / a.rows.length) * 100) : 0;
                    return (
                      <TR key={a.id} className="cursor-pointer" onClick={() => onOpen(a.id)}>
                        <TD className="text-center tabular-nums text-muted-foreground">{a.processNo}</TD>
                        <TD className="truncate font-medium">{a.facility || "-"}</TD>
                        <TD className="truncate text-muted-foreground">{a.process || "-"}</TD>
                        <TD className="tabular-nums">{a.date || "-"}</TD>
                        <TD className="text-right tabular-nums">{a.rows.length}</TD>
                        <TD className="text-right">
                          {high.length > 0 ? (
                            <Badge className="bg-destructive/10 text-destructive tabular-nums">{high.length}</Badge>
                          ) : (
                            <span className="text-muted-foreground">0</span>
                          )}
                        </TD>
                        <TD className="text-center tabular-nums text-muted-foreground">
                          {a.rows.length ? `${completedPct}%` : "-"}
                        </TD>
                        <TD onClick={(e) => e.stopPropagation()}>
                          <Button
                            variant="ghost"
                            size="icon-sm"
                            disabled={!canDelete}
                            className="text-destructive hover:text-destructive"
                            onClick={() => setDeleteTarget(a)}
                            aria-label="삭제"
                          >
                            <Trash2 className="size-3.5" />
                          </Button>
                        </TD>
                      </TR>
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
