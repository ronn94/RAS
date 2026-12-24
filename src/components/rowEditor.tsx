/**
 * 평가표 항목 한 건 고치기(2026-12-24) — PC는 목록 오른쪽 칸, 휴대폰은 화면 전체로 뜬다.
 * 예전의 옆으로 긴 표(20칸)에 있던 입력을 모두 옮겼다. 저장은 따로 누르지 않아도 된다(AssessmentDetail이 자동 저장).
 */
import * as React from "react";
import { ArrowRight, ArrowRightLeft, ChevronDown, ChevronUp, Copy, Trash2 } from "lucide-react";
import { AiButton, aiHazard } from "@/components/ai";
import { OwnerInput } from "@/components/fields";
import { PhotoSlot } from "@/components/photo";
import { Badge, Button, Input, Select, Textarea } from "@/components/ui";
import { getRiskThreshold, isHighRisk, riskAfter, riskBefore, riskTone } from "@/lib/risk";
import { classNames, typesOf } from "@/lib/settings";
import type { RiskItem } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";

export function RiskChip({ value, className }: { value: number | null; className?: string }) {
  return <span className={cn("inline-flex h-7 min-w-[34px] shrink-0 items-center justify-center rounded-lg px-1.5 text-[15px] font-extrabold tabular-nums", riskTone(value), className)}>{value ?? "-"}</span>;
}

/** 개선 전 → 개선 후 위험성 */
export function RiskChange({ row }: { row: RiskItem }) {
  const after = riskAfter(row);
  return (
    <span className="inline-flex shrink-0 items-center gap-1.5">
      <RiskChip value={riskBefore(row)} />
      <ArrowRight className="size-4 text-muted-foreground" aria-label="개선 후" />
      {after === null ? <span className="inline-flex h-7 items-center rounded-lg border border-dashed border-[#a9b3b8] px-2 text-xs font-bold text-muted-foreground">개선 전</span> : <RiskChip value={after} />}
    </span>
  );
}

export const statusTone = (s: string) => (s === "개선완료" ? "bg-[#ddf5ea] text-[#0a6b4b]" : s === "조치중" ? "bg-[#fff0c7] text-[#7a4b00]" : "bg-[#fbe3e3] text-[#a91f1f]");

function F({ label, children, className }: { label: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <label className={cn("block min-w-0 space-y-1.5", className)}>
      <span className="block text-xs text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function Score({ kind, value, onChange, disabled }: { kind: "p" | "s"; value: number | null; onChange: (v: number | null) => void; disabled: boolean }) {
  const { settings } = useStore();
  const options = kind === "p" ? settings.risk.likelihood : settings.risk.severity;
  return (
    <Select className="w-full" disabled={disabled} value={value ?? ""} onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}>
      <option value="">-</option>
      {options.map((o) => <option key={o.value} value={o.value}>{o.label ? `${o.value}점 · ${o.label}` : `${o.value}점`}</option>)}
    </Select>
  );
}

export function RowEditor({ row, process, linked, canEdit, canDelete, canMove, onPatch, onUp, onDown, onCopy, onMove, onRemove }: {
  row: RiskItem;
  process: string;
  /** 작업중지권·설문지에서 올라온 줄 — 고치면 원본 문서도 함께 바뀐다 */
  linked: "작업중지권" | "설문지" | null;
  canEdit: boolean;
  canDelete: boolean;
  canMove: boolean;
  onPatch: (p: Partial<RiskItem>) => void;
  onUp: () => void;
  onDown: () => void;
  onCopy: () => void;
  onMove: () => void;
  onRemove: () => void;
}) {
  const { settings } = useStore();
  const off = !canEdit;
  const classes = classNames(settings);
  const types = typesOf(settings, row.hazardClass);
  const area = "min-h-11 md:min-h-10";
  return (
    <div className="space-y-3.5">
      {linked && <p className="rounded-xl bg-accent px-3 py-2 text-xs text-accent-foreground">{linked}에서 올라온 항목입니다. 여기서 고치면 원본 문서도 함께 바뀝니다.</p>}
      <F label="유해위험요인"><Textarea disabled={off} value={row.hazard} onChange={(e) => onPatch({ hazard: e.target.value })} /></F>
      {canEdit && row.hazard.trim().length >= 4 && (
        /* AI 초안 — 빈 칸(위험분류·코드·현재조치·개선대책)만 채운다 */
        <AiButton
          title="유해위험요인을 보고 위험분류·코드와 현재조치·개선대책 초안을 빈 칸에 채웁니다"
          run={async () => {
            const x = await aiHazard({ hazard: row.hazard, process, subProcess: row.subProcess, withMeasures: true });
            const patch: Partial<RiskItem> = {};
            if (!row.hazardCode) { patch.hazardClass = x.hazardClass as RiskItem["hazardClass"]; patch.hazardCode = x.hazardCode; }
            if (!row.currentControl.trim() && x.currentControl) patch.currentControl = x.currentControl;
            if (!row.measure.trim() && x.measure) patch.measure = x.measure;
            onPatch(patch);
            return Object.keys(patch).length ? `${x.hazardCode} ${x.label} · ${x.reason || "초안입니다"} (확인 후 고쳐 주세요)` : `추천: ${x.hazardCode} ${x.label} — 이미 채워진 칸은 그대로 두었습니다`;
          }}
        />
      )}
      <div className="grid grid-cols-2 gap-2.5">
        <F label="위험분류">
          {/* 분류가 바뀌면 그 분류에 속하지 않는 위험코드는 남겨둘 수 없다 */}
          <Select className="w-full" disabled={off} value={row.hazardClass} onChange={(e) => onPatch({ hazardClass: e.target.value as RiskItem["hazardClass"], hazardCode: "" })}>
            <option value="">-</option>
            {(row.hazardClass && !classes.includes(row.hazardClass) ? [...classes, row.hazardClass] : classes).map((c) => <option key={c} value={c}>{c}</option>)}
          </Select>
        </F>
        <F label="위험코드">
          <Select className="w-full" disabled={off || !row.hazardClass} value={row.hazardCode ?? ""} onChange={(e) => onPatch({ hazardCode: e.target.value })}>
            <option value="">-</option>
            {(row.hazardCode && !types.some((t) => t.code === row.hazardCode) ? [...types, { code: row.hazardCode, label: "" }] : types).map((t) => <option key={t.code} value={t.code}>{`${t.code} ${t.label}`.trim()}</option>)}
          </Select>
        </F>
      </div>
      <F label="세부공정"><Textarea rows={1} className={area} disabled={off} value={row.subProcess} onChange={(e) => onPatch({ subProcess: e.target.value })} /></F>
      <F label="현재의 안전보건조치"><Textarea rows={1} className={area} disabled={off} value={row.currentControl} onChange={(e) => onPatch({ currentControl: e.target.value })} /></F>

      <fieldset className="rounded-xl bg-page p-3">
        <legend className="sr-only">개선 전 위험성</legend>
        <div className="mb-2 flex items-center gap-2 text-sm font-bold">개선 전 위험성<RiskChip value={riskBefore(row)} className="ml-auto" /></div>
        <div className="grid grid-cols-2 gap-2.5">
          <F label="가능성"><Score kind="p" disabled={off} value={row.p} onChange={(v) => onPatch({ p: v })} /></F>
          <F label="중대성"><Score kind="s" disabled={off} value={row.s} onChange={(v) => onPatch({ s: v })} /></F>
        </div>
      </fieldset>

      <F label="개선대책"><Textarea rows={1} className={area} disabled={off} value={row.measure} onChange={(e) => onPatch({ measure: e.target.value })} /></F>
      <div className="grid grid-cols-2 gap-2.5">
        <F label="조치상태">
          <Select className="w-full" disabled={off} value={row.status} onChange={(e) => onPatch({ status: e.target.value as RiskItem["status"] })}>
            {(row.status && !settings.statuses.includes(row.status) ? [...settings.statuses, row.status] : settings.statuses).map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
        </F>
        <F label="담당자"><OwnerInput className="h-11 rounded-[10px] border-field bg-background px-3 md:h-10" disabled={off} value={row.owner} onChange={(e) => onPatch({ owner: e.target.value })} /></F>
        <F label="개선예정일"><Input type="date" disabled={off} value={row.dueDate} onChange={(e) => onPatch({ dueDate: e.target.value })} /></F>
        <F label="개선일자"><Input type="date" disabled={off} value={row.improveDate} onChange={(e) => onPatch({ improveDate: e.target.value })} /></F>
      </div>

      <fieldset className="rounded-xl bg-page p-3">
        <legend className="sr-only">개선 후 위험성</legend>
        <div className="mb-2 flex items-center gap-2 text-sm font-bold">개선 후 위험성<RiskChip value={riskAfter(row)} className="ml-auto" /></div>
        <div className="grid grid-cols-2 gap-2.5">
          <F label="가능성"><Score kind="p" disabled={off} value={row.p2} onChange={(v) => onPatch({ p2: v })} /></F>
          <F label="중대성"><Score kind="s" disabled={off} value={row.s2} onChange={(v) => onPatch({ s2: v })} /></F>
        </div>
      </fieldset>

      {isHighRisk(row) && (
        <div className="grid grid-cols-2 gap-2.5">
          <PhotoSlot label="개선 전 사진" photoId={row.beforePhoto} disabled={off} onChange={(id) => onPatch({ beforePhoto: id })} />
          <PhotoSlot label="개선 후 사진" photoId={row.afterPhoto} disabled={off} onChange={(id) => onPatch({ afterPhoto: id })} />
        </div>
      )}
      <div className="grid grid-cols-[1fr_2fr] gap-2.5">
        <F label="평가코드"><Input disabled={off} value={row.code} placeholder={isHighRisk(row) ? "" : `${getRiskThreshold()}점 이상`} onChange={(e) => onPatch({ code: e.target.value })} /></F>
        <F label="비고"><Textarea rows={1} className={area} disabled={off} value={row.note} onChange={(e) => onPatch({ note: e.target.value })} /></F>
      </div>

      <div className="flex flex-wrap gap-1.5 border-t pt-3">
        <Button variant="outline" size="sm" disabled={off} onClick={onUp}><ChevronUp />위로</Button>
        <Button variant="outline" size="sm" disabled={off} onClick={onDown}><ChevronDown />아래로</Button>
        <Button variant="outline" size="sm" disabled={off} onClick={onCopy}><Copy />복제</Button>
        <Button variant="outline" size="sm" disabled={off || !canMove} title={canMove ? undefined : "이동할 다른 평가표가 없습니다"} onClick={onMove}><ArrowRightLeft />다른 공정으로</Button>
        <Button variant="destructive" size="sm" className="ml-auto" disabled={!canDelete} onClick={onRemove}><Trash2 />삭제</Button>
      </div>
    </div>
  );
}

export function RowBadge({ status }: { status: string }) {
  return <Badge className={statusTone(status)}>{status || "미지정"}</Badge>;
}
