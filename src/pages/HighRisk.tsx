import * as React from "react";
import { Camera, Printer, ShieldAlert } from "lucide-react";
import {
  Button,
  Card,
  Checkbox,
  Dialog,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  EmptyState,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui";
import { PhotoSlot, usePhotoUrl } from "@/components/photo";
import { ScoreSelect } from "@/components/fields";
import { FilterPills, PageHead } from "@/components/pageHead";
import { RiskChange, RowBadge } from "@/components/rowEditor";
import { PhotoSheet, type SheetEntry } from "@/print/PhotoSheet";
import { getRiskThreshold, isHighRisk } from "@/lib/risk";
import type { RiskItem } from "@/lib/types";
import { classNames } from "@/lib/settings";
import { useStore } from "@/store";
import { printDoc } from "@/lib/printDoc";

export type HighRiskFilter = "all" | "open" | "nophoto" | "nomeasure";
const TEST: Record<HighRiskFilter, (r: RiskItem) => boolean> = {
  all: () => true,
  open: (r) => r.status !== "개선완료",
  nophoto: (r) => !r.beforePhoto || !r.afterPhoto,
  nomeasure: (r) => !r.measure.trim(),
};

/** 카드 안의 사진 — 없으면 '올리기' 자리를 보여 준다 */
function CardPhoto({ id, label, after }: { id?: string; label: string; after?: boolean }) {
  const url = usePhotoUrl(id);
  if (!url)
    return (
      <span className="flex h-28 min-w-0 flex-1 flex-col items-center justify-center gap-1 rounded-[10px] border border-dashed border-[#a9b3b8] bg-[#f7f9f9] text-[13px] font-bold text-muted-foreground md:h-40">
        <Camera className="size-5" />
        {label} 사진 없음
      </span>
    );
  return (
    <span className="relative block h-28 min-w-0 flex-1 overflow-hidden rounded-[10px] bg-muted md:h-40">
      <img src={url} alt={`${label} 사진`} loading="lazy" className="size-full object-cover" />
      <span className={`absolute bottom-1.5 left-1.5 rounded-full px-2 py-0.5 text-xs font-bold text-white ${after ? "bg-[#0a6b4b]" : "bg-ink"}`}>{label}</span>
    </span>
  );
}

export function HighRiskPage({ initialFilter }: { initialFilter?: HighRiskFilter }) {
  const { assessments, updateRow, settings, canEdit, canUploadPhoto } = useStore();
  const [selected, setSelected] = React.useState<Set<string>>(new Set());
  const [editId, setEditId] = React.useState<string | null>(null);
  const [fClass, setFClass] = React.useState("");
  const [show, setShow] = React.useState<HighRiskFilter>(initialFilter ?? "all");
  const [fProcess, setFProcess] = React.useState("");
  const [q, setQ] = React.useState("");

  const all: SheetEntry[] = React.useMemo(
    () =>
      assessments.flatMap((a) =>
        a.rows.filter(isHighRisk).map((row) => ({ assessment: a, row })),
      ),
    [assessments],
  );

  const processes = [...new Set(all.map((e) => e.assessment.process).filter(Boolean))];
  const count = (k: HighRiskFilter) => all.filter((e) => TEST[k](e.row)).length;

  const entries = all.filter(({ assessment, row }) => {
    if (fClass && row.hazardClass !== fClass) return false;
    if (fProcess && assessment.process !== fProcess) return false;
    // 고치는 중인 항목은 조건에서 벗어나도 자리를 지킨다
    if (row.id !== editId && !TEST[show](row)) return false;
    if (q) {
      const hay = [row.code, row.hazard, row.measure, row.improveContent, assessment.process].join(" ").toLowerCase();
      if (!hay.includes(q.toLowerCase())) return false;
    }
    return true;
  });

  // 평가코드 순 정렬 (사용자 확정: 출력 순서 = 평가코드순)
  const byCode = [...entries].sort((a, b) => a.row.code.localeCompare(b.row.code, "ko", { numeric: true }));
  const printEntries = byCode.filter((e) => selected.has(e.row.id));
  // 화면에서는 아직 개선되지 않은 항목을 앞에 둔다
  const sorted = [...byCode.filter((e) => TEST.open(e.row)), ...byCode.filter((e) => !TEST.open(e.row))];
  const editing = all.find((e) => e.row.id === editId) ?? null;

  const toggle = (id: string) =>
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const allSelected = sorted.length > 0 && sorted.every((e) => selected.has(e.row.id));
  const toggleAll = () =>
    setSelected(allSelected ? new Set() : new Set(sorted.map((e) => e.row.id)));

  const patch = (entry: SheetEntry, p: Partial<RiskItem>) =>
    void updateRow(entry.assessment.id, entry.row.id, p);

  return (
    <div className="space-y-3 md:space-y-4">
      <PageHead desc={`위험성 ${getRiskThreshold()}점 이상 ${all.length}건 · 사진을 넣고 골라서 사진대지로 인쇄합니다`} className="max-md:hidden">
        <Button variant="outline" disabled={!sorted.length} onClick={toggleAll}>{allSelected ? "전체 해제" : "전체 선택"}</Button>
        <Button disabled={printEntries.length === 0} onClick={() => printDoc()}>
          <Printer />
          {printEntries.length ? `사진대지 인쇄 ${printEntries.length}건` : "사진대지 인쇄"}
        </Button>
      </PageHead>

      <div className="no-print flex flex-wrap items-center gap-2">
        <FilterPills<HighRiskFilter>
          className="max-md:order-2 max-md:w-full"
          value={show}
          onChange={setShow}
          items={[
            { key: "all", label: "전체", count: count("all") },
            { key: "open", label: "개선 전", count: count("open") },
            { key: "nophoto", label: "사진 없음", count: count("nophoto") },
            ...(count("nomeasure") ? [{ key: "nomeasure" as const, label: "대책 없음", count: count("nomeasure") }] : []),
          ]}
        />
        <span className="flex-1 max-md:hidden" />
        <Input type="search" className="max-md:w-0 max-md:min-w-0 max-md:flex-1 md:order-3 md:w-56" placeholder="위험 내용, 코드 찾기" aria-label="위험 내용, 코드 찾기" value={q} onChange={(e) => setQ(e.target.value)} />
        <Select className="max-md:w-28" value={fProcess} onChange={(e) => setFProcess(e.target.value)} aria-label="공정">
          <option value="">공정 전체</option>
          {processes.map((x) => <option key={x} value={x}>{x}</option>)}
        </Select>
        <Select className="max-md:hidden" value={fClass} onChange={(e) => setFClass(e.target.value)} aria-label="위험분류">
          <option value="">분류 전체</option>
          {classNames(settings).map((c) => <option key={c} value={c}>{c}</option>)}
        </Select>
      </div>

      {sorted.length === 0 ? (
        <Card className="no-print py-0">
          <EmptyState icon={<ShieldAlert className="size-6 text-muted-foreground" />}>{all.length ? "조건에 맞는 항목이 없습니다." : "고위험군 항목이 없습니다."}</EmptyState>
        </Card>
      ) : (
        <div className="no-print grid gap-3 @2xl/main:grid-cols-2 @5xl/main:grid-cols-3 md:gap-4">
          {sorted.map((e) => {
            const on = selected.has(e.row.id);
            return (
              <article key={e.row.id} className={`relative flex flex-col gap-2.5 rounded-2xl bg-card px-4 py-3 ${on ? "border border-[#00a875] ring-1 ring-[#00a875]" : "border"}`}>
                <div className="flex items-center gap-2">
                  {/* 체크 칸은 누르는 자리를 넓게 둔다 */}
                  <label className="relative z-10 -my-2 -ml-2 grid size-10 shrink-0 cursor-pointer place-content-center">
                    <Checkbox checked={on} onChange={() => toggle(e.row.id)} aria-label={`${e.row.code || e.row.hazard} 고르기`} />
                  </label>
                  <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground"><b className="text-foreground tabular-nums">{e.row.code || "-"}</b> · {e.assessment.process || "-"}</span>
                  <RiskChange row={e.row} />
                </div>
                {/* 카드 어디를 눌러도 사진·개선내용 창이 열린다 */}
                <button type="button" onClick={() => setEditId(e.row.id)} className="text-left text-[15px] leading-snug font-bold break-keep after:absolute after:inset-0 after:rounded-2xl focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/40">{e.row.hazard || "(위험내용 없음)"}</button>
                <span className="mt-auto flex gap-2">
                  <CardPhoto id={e.row.beforePhoto} label="개선 전" />
                  <CardPhoto id={e.row.afterPhoto} label="개선 후" after />
                </span>
                <span className="flex items-center gap-2 text-sm">
                  <span className="shrink-0 text-muted-foreground">대책</span>
                  <span className="min-w-0 flex-1 truncate">{e.row.improveContent || e.row.measure || "-"}</span>
                  {TEST.open(e.row) && <RowBadge status={e.row.status} />}
                </span>
              </article>
            );
          })}
        </div>
      )}

      {/* 휴대폰 — 하나라도 고르면 아래에 인쇄 줄이 뜬다 */}
      {printEntries.length > 0 && (
        <div className="no-print m-0! fixed inset-x-3 bottom-[calc(62px+env(safe-area-inset-bottom))] z-20 flex items-center gap-2 rounded-2xl bg-ink p-2 pl-4 text-white shadow-xl md:hidden">
          <b className="flex-1 text-sm">{printEntries.length}건 선택</b>
          <button type="button" className="h-11 px-2 text-sm font-bold" onClick={() => setSelected(new Set())}>해제</button>
          <Button onClick={() => printDoc()}><Printer />사진대지</Button>
        </div>
      )}

      {/* 관리 다이얼로그 */}
      <Dialog open={!!editing} onClose={() => setEditId(null)} className="sm:max-w-2xl">
        {editing && (
          <>
            <DialogHeader>
              <DialogTitle>
                {editing.row.code || "평가코드 미부여"} · {editing.assessment.process || "공정 미입력"}
              </DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-3">
                <PhotoSlot
                  label="개선 전 사진"
                  photoId={editing.row.beforePhoto}
                  onChange={(id) => patch(editing, { beforePhoto: id })}
                  disabled={!canUploadPhoto}
                />
                <PhotoSlot
                  label="개선 후 사진"
                  photoId={editing.row.afterPhoto}
                  onChange={(id) => patch(editing, { afterPhoto: id })}
                  disabled={!canUploadPhoto}
                />
              </div>
              <fieldset disabled={!canEdit} className="space-y-4">
              <div className="space-y-1.5">
                <Label>위험내용</Label>
                <Textarea
                  value={editing.row.hazard}
                  onChange={(ev) => patch(editing, { hazard: ev.target.value })}
                />
              </div>
              <div className="space-y-1.5">
                <Label>개선내용</Label>
                <Textarea
                  value={editing.row.improveContent}
                  placeholder={editing.row.measure || "개선대책 내용을 입력하세요"}
                  onChange={(ev) => patch(editing, { improveContent: ev.target.value })}
                />
              </div>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                <div className="space-y-1.5">
                  <Label>개선일자</Label>
                  <Input
                    type="date"
                    value={editing.row.improveDate}
                    onChange={(ev) => patch(editing, { improveDate: ev.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>개선 후 가능성</Label>
                  <ScoreSelect
                    kind="p"
                    value={editing.row.p2}
                    onChange={(v) => patch(editing, { p2: v })}
                    className="h-11 rounded-xl border-field bg-background md:h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>개선 후 중대성</Label>
                  <ScoreSelect
                    kind="s"
                    value={editing.row.s2}
                    onChange={(v) => patch(editing, { s2: v })}
                    className="h-11 rounded-xl border-field bg-background md:h-10"
                  />
                </div>
                <div className="space-y-1.5">
                  <Label>조치상태</Label>
                  <Select
                    value={editing.row.status}
                    onChange={(ev) => patch(editing, { status: ev.target.value as RiskItem["status"] })}
                    className="w-full"
                  >
                    {settings.statuses.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </Select>
                </div>
              </div>
              </fieldset>
            </div>
            <DialogFooter>
              <Button variant="outline" onClick={() => setEditId(null)}>
                닫기
              </Button>
            </DialogFooter>
          </>
        )}
      </Dialog>

      {/* 인쇄용 사진대지 (화면에서는 숨김) */}
      <PhotoSheet entries={printEntries} />
    </div>
  );
}
