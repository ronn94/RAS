import * as React from "react";
import { ArrowLeft, ChevronLeft, ChevronRight, EllipsisVertical, FileDown, FileUp, Info, Printer, X } from "lucide-react";
import {
  Badge,
  Button,
  Card,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  Select,
  Table,
  TBody,
  TD,
  TH,
  THead,
  TR,
} from "@/components/ui";
import { ProcessSelect } from "@/components/fields";
import { FilterPills, ProgressBar, useDetailHead, useMedia } from "@/components/pageHead";
import { RiskChange, RowBadge, RowEditor } from "@/components/rowEditor";
import { Popup } from "@/components/shell";
import { usePrintSettled } from "@/components/printSettled";
import { exportAssessment, importRows } from "@/lib/excel";
import { AssessmentSheet } from "@/print/AssessmentSheet";
import { isHighRisk, reassignCodes } from "@/lib/risk";
import { emptyRow, type Assessment, type RiskItem } from "@/lib/types";
import { classNames } from "@/lib/settings";
import { useStore } from "@/store";
import { printDoc } from "@/lib/printDoc";

/** 인쇄할 내용이 바뀔 때만 다시 그린다 */
const PrintSheet = React.memo(AssessmentSheet);

type Show = "all" | "left" | "high";

export function AssessmentDetail({ assessment, focusRow, onBack }: { assessment: Assessment; focusRow?: string | null; onBack: () => void }) {
  const { assessments, saveAssessment, settings, stopWorks, surveys, canEdit, canDelete } = useStore();
  const [draft, setDraft] = React.useState<Assessment>(assessment);
  const printed = usePrintSettled(draft);
  /** 문서 정보(대상시설·공정명 등)는 헤더에 이미 요약이 보여 기본은 접어 둔다 */
  const [infoOpen, setInfoOpen] = React.useState(false);
  const [q, setQ] = React.useState("");
  const [fClass, setFClass] = React.useState("");
  const [show, setShow] = React.useState<Show>("all");
  /** 고치는 줄 — 넓은 PC(1320px 이상)는 오른쪽 칸, 그보다 좁으면 화면 전체로 뜬다 */
  const [rowId, setRowId] = React.useState<string | null>(focusRow ?? null);
  const split = useMedia("(min-width: 1320px)");
  const [saving, setSaving] = React.useState<"" | "저장 중…" | "저장했습니다" | "저장하지 못했습니다">("");
  useDetailHead(draft.process || "공정명 미입력", onBack);
  const fileRef = React.useRef<HTMLInputElement>(null);
  const [pending, setPending] = React.useState<RiskItem[] | null>(null);
  const [moveRowId, setMoveRowId] = React.useState<string | null>(null);
  const [moveTargetId, setMoveTargetId] = React.useState("");

  /** 작업중지권에서 이관돼 올라온 행 id — 그 행은 원본과 양방향으로 묶여 있다 */
  const stopWorkRowIds = React.useMemo(
    () =>
      new Set(
        stopWorks
          .filter((v) => v.movedTo?.assessmentId === assessment.id)
          .map((v) => v.movedTo?.rowId)
          .filter((id): id is string => !!id),
      ),
    [stopWorks, assessment.id],
  );

  /** 설문지(의견청취)에서 이관돼 올라온 행 id — 마찬가지로 양방향으로 묶여 있다 */
  const surveyRowIds = React.useMemo(
    () =>
      new Set(
        surveys
          .filter((v) => v.movedTo?.assessmentId === assessment.id)
          .map((v) => v.movedTo?.rowId)
          .filter((id): id is string => !!id),
      ),
    [surveys, assessment.id],
  );

  // 입력 중에는 로컬 상태로 두고, 멈추면 저장한다
  const first = React.useRef(true);
  /** 아직 저장하지 못한 내용 — 저장하기 전에 화면을 나가면 나가면서 저장한다 */
  const unsaved = React.useRef<Assessment | null>(null);
  const timer = React.useRef<ReturnType<typeof setTimeout>>(undefined);
  /** 보내고 있는 저장 — 끝나면 성공했는지 알려 준다 */
  const sending = React.useRef<Promise<boolean>>(Promise.resolve(true));
  const save = React.useCallback((v: Assessment) => {
    unsaved.current = null;
    sending.current = saveAssessment(v).then(
      () => { setSaving("저장했습니다"); return true; },
      () => { unsaved.current ??= v; setSaving("저장하지 못했습니다"); return false; },
    );
    return sending.current;
  }, [saveAssessment]);
  /** '저장' 단추 — 남은 내용까지 저장된 것을 보고 닫는다. 실패하면 닫지 않는다 */
  const [closing, setClosing] = React.useState(false);
  const saveAndClose = async () => {
    clearTimeout(timer.current);
    setClosing(true);
    const ok = await (unsaved.current ? save(unsaved.current) : sending.current);
    setClosing(false);
    if (ok) setRowId(null);
  };
  React.useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    unsaved.current = draft;
    setSaving("저장 중…");
    const t = setTimeout(() => void save(draft), 400);
    timer.current = t;
    return () => clearTimeout(t);
  }, [draft, save]);
  React.useEffect(() => () => {
    if (unsaved.current) void saveAssessment(unsaved.current);
  }, [saveAssessment]);

  const patch = (p: Partial<Assessment>) => setDraft((d) => ({ ...d, ...p }));
  const patchRow = (id: string, p: Partial<RiskItem>) =>
    setDraft((d) => ({ ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

  const addRow = () => {
    const row = emptyRow();
    setDraft((d) => ({ ...d, rows: [...d.rows, row] }));
    setQ("");
    setFClass("");
    setShow("all");
    setRowId(row.id);
  };

  /** 엑셀에서 읽은 행을 현재 평가표에 반영 */
  const readFile = async (file: File) => {
    try {
      setPending(await importRows(file));
    } catch (e) {
      alert(`엑셀을 읽지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    }
  };
  const applyRows = (mode: "append" | "replace") => {
    if (!pending) return;
    setDraft((d) => ({ ...d, rows: mode === "append" ? [...d.rows, ...pending] : pending }));
    setPending(null);
  };
  const duplicateRow = (id: string) => {
    const copyId = crypto.randomUUID();
    setDraft((d) => {
      const i = d.rows.findIndex((r) => r.id === id);
      if (i < 0) return d;
      const rows = [...d.rows];
      rows.splice(i + 1, 0, { ...d.rows[i], id: copyId, code: "" });
      return { ...d, rows };
    });
    setRowId(copyId);
  };
  const removeRow = (id: string) => {
    if (!confirm("이 항목을 삭제할까요? 되돌릴 수 없습니다.")) return;
    setRowId(null);
    setDraft((d) => ({ ...d, rows: d.rows.filter((r) => r.id !== id) }));
  };

  const moveTargets = assessments.filter((a) => a.id !== draft.id);
  const moveRowToAssessment = async () => {
    const row = draft.rows.find((r) => r.id === moveRowId);
    const target = assessments.find((a) => a.id === moveTargetId);
    if (!row || !target) return;
    // 평가코드는 평가표마다 다시 매겨지므로 옮긴 뒤 저장 시 자동으로 재계산되게 비워 둔다
    const moved: RiskItem = { ...row, code: "" };
    setDraft((d) => ({ ...d, rows: d.rows.filter((r) => r.id !== moveRowId) }));
    await saveAssessment({ ...target, rows: [...target.rows, moved] });
    setMoveRowId(null);
    setMoveTargetId("");
    setRowId(null);
  };
  const moveRow = (id: string, dir: -1 | 1) =>
    setDraft((d) => {
      const i = d.rows.findIndex((r) => r.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= d.rows.length) return d;
      const rows = [...d.rows];
      [rows[i], rows[j]] = [rows[j], rows[i]];
      return { ...d, rows };
    });

  /** 평가코드는 저장할 때 다시 매겨진다 — 화면에도 같은 결과를 보여 준다 */
  const rows = React.useMemo(() => reassignCodes(draft).rows, [draft]);
  const isLeft = (r: RiskItem) => r.status !== "개선완료";
  const visible = rows.filter((r) => {
    if (fClass && r.hazardClass !== fClass) return false;
    // 고치는 중인 줄은 조건에서 벗어나도(예: 개선완료로 바꿔도) 자리를 지킨다
    if (r.id !== rowId && ((show === "left" && !isLeft(r)) || (show === "high" && !isHighRisk(r)))) return false;
    if (q) {
      const hay = [r.subProcess, r.hazard, r.currentControl, r.measure, r.note, r.owner, r.code].join(" ").toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  const highCount = rows.filter(isHighRisk).length;
  const leftCount = rows.filter(isLeft).length;
  const at = visible.findIndex((r) => r.id === rowId);
  const current = at >= 0 ? visible[at] : split ? (visible[0] ?? null) : null;
  const currentAt = at >= 0 ? at : 0;
  const linkOf = (id: string) => (stopWorkRowIds.has(id) ? ("작업중지권" as const) : surveyRowIds.has(id) ? ("설문지" as const) : null);

  /** 대시보드에서 항목을 눌러 들어오면 그 줄까지 내려간다 */
  React.useEffect(() => {
    if (focusRow) document.getElementById(`row-${focusRow}`)?.scrollIntoView({ block: "center" });
  }, [focusRow]);
  /** 화면 전체로 뜬 동안 뒤 목록이 같이 밀리지 않게 */
  const overlay = !split && !!current;
  React.useEffect(() => {
    if (!overlay) return;
    document.body.style.overflow = "hidden";
    return () => { document.body.style.overflow = ""; };
  }, [overlay]);

  const editor = current && (
    <RowEditor
      key={current.id}
      row={current}
      process={draft.process}
      linked={linkOf(current.id)}
      canEdit={canEdit}
      canDelete={canDelete}
      canMove={moveTargets.length > 0}
      onPatch={(p) => { setRowId(current.id); patchRow(current.id, p); }}
      onUp={() => { setRowId(current.id); moveRow(current.id, -1); }}
      onDown={() => { setRowId(current.id); moveRow(current.id, 1); }}
      onCopy={() => duplicateRow(current.id)}
      onMove={() => setMoveRowId(current.id)}
      onRemove={() => removeRow(current.id)}
    />
  );
  const editorHead = current && (
    <>
      <b className="text-[17px]">{current.code || `${rows.findIndex((r) => r.id === current.id) + 1}번`}</b>
      <RowBadge status={current.status} />
      <span role="status" className={`min-w-0 flex-1 truncate text-right text-xs ${saving === "저장하지 못했습니다" ? "font-bold text-destructive" : "text-muted-foreground"}`}>{saving || (canEdit ? "자동 저장" : "보기 전용")}</span>
    </>
  );
  const step = (d: -1 | 1) => (
    <Button variant="outline" size="icon" disabled={!visible[currentAt + d]} onClick={() => setRowId(visible[currentAt + d].id)} aria-label={d < 0 ? "이전 항목" : "다음 항목"}>
      {d < 0 ? <ChevronLeft /> : <ChevronRight />}
    </Button>
  );
  const menuRow = "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-muted disabled:opacity-50 [&_svg]:size-5 [&_svg]:text-muted-foreground";

  return (
    <div className="space-y-3 md:space-y-4">
      <input
        ref={fileRef}
        type="file"
        accept=".xlsx,.xls"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = "";
          if (f) void readFile(f);
        }}
      />
      {/* 머리 — 휴대폰은 상단바에 공정 이름이 있어 PC에서만 보인다 */}
      <div className="no-print hidden items-center gap-2 md:flex">
        <Button variant="ghost" size="icon" onClick={onBack} aria-label="목록으로">
          <ArrowLeft />
        </Button>
        <h1 className="min-w-0 truncate text-[22px] font-extrabold">{draft.process || "공정명 미입력"}</h1>
        <p className="min-w-0 flex-1 truncate text-sm text-muted-foreground max-lg:invisible">
          {draft.facility || "대상시설 미입력"} · 평가일 {draft.date || "-"} · 항목 {rows.length} · 고위험 {highCount}
        </p>
        <Button variant="outline" onClick={() => setInfoOpen(true)}>문서 정보</Button>
        <Popup label="엑셀" className="w-52" triggerClassName="h-10 rounded-xl border border-field bg-background px-3.5 text-sm font-bold hover:bg-muted" trigger="엑셀">
          {(close) => (
            <>
              <button type="button" className={menuRow} disabled={!canEdit} onClick={() => { close(); fileRef.current?.click(); }}><FileUp />엑셀 불러오기</button>
              <button type="button" className={menuRow} onClick={() => { close(); void exportAssessment(draft); }}><FileDown />엑셀 저장</button>
            </>
          )}
        </Popup>
        <Button variant="outline" onClick={() => printDoc(draft.process)}><Printer />인쇄</Button>
        <Button disabled={!canEdit} onClick={addRow} title={canEdit ? undefined : "보기 전용 계정입니다"}>항목 추가</Button>
      </div>

      <div className="no-print flex items-center gap-3 text-xs text-muted-foreground md:hidden">
        <ProgressBar value={rows.length ? ((rows.length - leftCount) / rows.length) * 100 : 0} className="flex-1" />
        <span>{rows.length}건 중 <b className="text-foreground">{rows.length - leftCount}건 개선</b></span>
      </div>

      <div className="no-print flex flex-wrap items-center gap-2">
        <FilterPills<Show> value={show} onChange={(k) => { setShow(k); setRowId(null); }} items={[{ key: "all", label: "전체", count: rows.length }, { key: "left", label: "남은 것", count: leftCount }, { key: "high", label: "고위험", count: highCount }]} />
        <span className="flex-1" />
        <Select className="max-md:hidden" value={fClass} onChange={(e) => setFClass(e.target.value)} aria-label="위험분류">
          <option value="">위험분류 전체</option>
          {classNames(settings).map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
        <Input type="search" className="md:w-60" placeholder="항목 찾기" aria-label="항목 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>

      {visible.length === 0 ? (
        <Card className="no-print py-0">
          <EmptyState>{rows.length ? "조건에 맞는 항목이 없습니다." : "아직 항목이 없습니다. ‘항목 추가’로 시작하세요."}</EmptyState>
        </Card>
      ) : (
        <div className="no-print flex items-start gap-4">
          {/* 휴대폰·태블릿 세로 카드 */}
          <div className="w-full space-y-2.5 lg:hidden">
            {visible.map((r) => (
              <button key={r.id} type="button" onClick={() => setRowId(r.id)} className="block w-full space-y-2 rounded-2xl bg-card px-4 py-3 text-left border active:bg-muted">
                <span className="flex items-center gap-2">
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{[r.hazardClass, r.subProcess].filter(Boolean).join(" · ") || "분류 없음"}</span>
                  <RiskChange row={r} />
                </span>
                <b className="block text-base leading-snug break-keep">{r.hazard || "(유해위험요인 없음)"}</b>
                <span className="flex items-center gap-2 text-sm">
                  <span className="shrink-0 text-muted-foreground">대책</span>
                  <span className="min-w-0 flex-1">{r.measure || "-"}</span>
                  {linkOf(r.id) && <Badge variant="secondary">{linkOf(r.id)}</Badge>}
                  {isLeft(r) && <RowBadge status={r.status} />}
                </span>
              </button>
            ))}
          </div>
          {/* PC 목록 */}
          <Card className="hidden min-w-0 flex-1 py-0 lg:block">
            <Table className="table-fixed [&_:is(th,td)]:px-3.5">
              <THead>
                <TR className="hover:bg-transparent">
                  <TH className="w-12 text-center">No.</TH>
                  <TH className="w-28">세부공정</TH>
                  <TH>유해위험요인</TH>
                  <TH className="w-[24%]">개선대책</TH>
                  <TH className="w-[150px]">위험성</TH>
                </TR>
              </THead>
              <TBody>
                {visible.map((r) => (
                  <TR key={r.id} id={`row-${r.id}`} aria-selected={split && r.id === current?.id} onClick={() => setRowId(r.id)} className={`h-[70px] cursor-pointer ${split && r.id === current?.id ? "bg-accent hover:bg-accent" : ""}`}>
                    <TD className="text-center text-muted-foreground tabular-nums">{rows.findIndex((x) => x.id === r.id) + 1}</TD>
                    <TD className="text-[13px] leading-snug whitespace-normal break-keep text-muted-foreground">{r.subProcess || "-"}<br />{r.hazardClass}</TD>
                    <TD className="whitespace-normal">
                      <button type="button" className="text-left text-[15px] leading-snug font-bold break-keep">{r.hazard || "(유해위험요인 없음)"}</button>
                      {(linkOf(r.id) || isLeft(r)) && <span className="mt-1 flex gap-1.5">{isLeft(r) && <RowBadge status={r.status} />}{linkOf(r.id) && <Badge variant="secondary">{linkOf(r.id)}</Badge>}</span>}
                    </TD>
                    <TD className="leading-snug whitespace-normal break-keep">{r.measure || "-"}</TD>
                    <TD><RiskChange row={r} /></TD>
                  </TR>
                ))}
              </TBody>
            </Table>
          </Card>
          {split && (
            <section aria-label="고른 항목" className="scroll-slim sticky top-5 max-h-[calc(100svh-96px)] w-[400px] shrink-0 overflow-y-auto rounded-2xl bg-card px-5 pb-5 border">
              <div className="sticky top-0 z-10 -mx-5 mb-3 flex items-center gap-2 border-b bg-card px-5 py-3">{editorHead}</div>
              {editor}
            </section>
          )}
        </div>
      )}

      {/* 휴대폰 아래 버튼 줄 */}
      <div className="no-print phone-bar fixed inset-x-0 bottom-0 z-30 m-0! flex gap-2 border-t bg-background px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] md:hidden">
        <Popup label="더보기" className="top-auto right-auto bottom-full left-0 mb-2" triggerClassName="grid size-12 place-content-center rounded-xl border border-field" trigger={<EllipsisVertical className="size-5" />}>
          {(close) => (
            <>
              <button type="button" className={menuRow} onClick={() => { close(); setInfoOpen(true); }}><Info />문서 정보</button>
              <button type="button" className={menuRow} disabled={!canEdit} onClick={() => { close(); fileRef.current?.click(); }}><FileUp />엑셀 불러오기</button>
              <button type="button" className={menuRow} onClick={() => { close(); void exportAssessment(draft); }}><FileDown />엑셀 저장</button>
            </>
          )}
        </Popup>
        <Button variant="outline" size="lg" onClick={() => printDoc(draft.process)}><Printer />인쇄</Button>
        <Button size="lg" className="flex-1" disabled={!canEdit} onClick={addRow}>항목 추가</Button>
      </div>

      {overlay && (
        <div role="dialog" aria-modal="true" aria-label="항목 수정" className="no-print fixed inset-0 z-40 m-0! flex flex-col bg-background">
          <div className="flex h-14 shrink-0 items-center gap-2 border-b pr-1.5 pl-4">
            {editorHead}
            <Button variant="ghost" size="icon" onClick={() => setRowId(null)} aria-label="닫기"><X className="size-6!" /></Button>
          </div>
          <div className="mx-auto w-full max-w-2xl min-h-0 flex-1 overflow-y-auto overscroll-contain p-4">{editor}</div>
          <div className="flex shrink-0 items-center gap-2 border-t px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))]">
            {step(-1)}
            <span className="min-w-14 text-center text-sm text-muted-foreground tabular-nums">{currentAt + 1} / {visible.length}</span>
            {step(1)}
            {canEdit ? (
              <Button size="lg" className="flex-1" disabled={closing} onClick={() => void saveAndClose()}>{closing ? "저장 중…" : "저장"}</Button>
            ) : (
              <Button size="lg" className="flex-1" onClick={() => setRowId(null)}>닫기</Button>
            )}
          </div>
        </div>
      )}

      <Dialog open={infoOpen} onClose={() => setInfoOpen(false)}>
        <DialogHeader><DialogTitle>문서 정보</DialogTitle></DialogHeader>
        <div className="grid grid-cols-1 gap-3.5">
          <div className="space-y-1.5">
            <Label>대상시설</Label>
            <Input disabled={!canEdit} value={draft.facility} onChange={(e) => patch({ facility: e.target.value })} placeholder="○○공공하수처리시설" />
          </div>
          <div className="space-y-1.5">
            <Label>공정명</Label>
            <ProcessSelect value={draft.process} onChange={(v) => patch({ process: v })} disabled={!canEdit} />
          </div>
          <div className="space-y-1.5">
            <Label>평가일</Label>
            <Input disabled={!canEdit} type="date" value={draft.date} onChange={(e) => patch({ date: e.target.value })} />
          </div>
          <div className="space-y-1.5">
            <Label>공정순번 (평가코드 중간 숫자)</Label>
            <Input disabled={!canEdit} type="number" min={1} value={draft.processNo} onChange={(e) => patch({ processNo: Math.max(1, Number(e.target.value) || 1) })} />
          </div>
        </div>
        <DialogFooter><Button onClick={() => setInfoOpen(false)}>닫기</Button></DialogFooter>
      </Dialog>

      <Dialog open={!!pending} onClose={() => setPending(null)}>
        <DialogHeader>
          <DialogTitle>엑셀에서 {pending?.length ?? 0}건을 읽었습니다</DialogTitle>
        </DialogHeader>
        <div className="space-y-2 text-sm text-muted-foreground">
          <p>컬럼 머리말을 읽어 세부공정·유해위험요인·위험성 점수 등을 자동으로 맞췄습니다.</p>
          {pending && pending.length > 0 && (
            <ul className="max-h-40 space-y-1 overflow-y-auto rounded-xl bg-muted/40 p-3 text-xs">
              {pending.slice(0, 5).map((r, i) => (
                <li key={r.id} className="truncate">
                  {i + 1}. {r.hazard || r.subProcess || "(내용 없음)"} · {r.p ?? "-"}×{r.s ?? "-"}
                </li>
              ))}
              {pending.length > 5 && <li>… 외 {pending.length - 5}건</li>}
            </ul>
          )}
          <p>현재 평가표에는 {draft.rows.length}건이 있습니다. 어떻게 할까요?</p>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setPending(null)}>
            취소
          </Button>
          <Button variant="destructive" onClick={() => applyRows("replace")}>
            기존 행 교체
          </Button>
          <Button onClick={() => applyRows("append")}>아래에 추가</Button>
        </DialogFooter>
      </Dialog>

      <Dialog open={!!moveRowId} onClose={() => setMoveRowId(null)}>
        <DialogHeader>
          <DialogTitle>다른 공정으로 이동</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <p className="text-sm text-muted-foreground">
            이 행을 아래에서 고른 평가표로 옮깁니다. 평가코드는 옮긴 평가표 기준으로 다시 매겨집니다.
          </p>
          <Select className="w-full" value={moveTargetId} onChange={(e) => setMoveTargetId(e.target.value)}>
            <option value="">이동할 평가표 선택</option>
            {moveTargets.map((a) => (
              <option key={a.id} value={a.id}>
                {a.facility || "시설 미입력"} · {a.process || "공정 미입력"} ({a.date || "날짜 미입력"})
              </option>
            ))}
          </Select>
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setMoveRowId(null)}>
            취소
          </Button>
          <Button disabled={!moveTargetId} onClick={() => void moveRowToAssessment()}>
            이동
          </Button>
        </DialogFooter>
      </Dialog>

      {/* 인쇄용 위험성 평가표 (화면에서는 숨김) */}
      <PrintSheet assessment={printed} />
    </div>
  );
}
