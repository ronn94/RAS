/**
 * 대시보드 차트 — 라이브러리 없이 HTML/SVG로 그린다.
 * 규칙: 단일 계열은 한 가지 색, 두 계열은 검증된 계열색 2종 + 범례·직접 라벨,
 * 축은 하나만, 숫자·라벨은 텍스트 색을 쓰고 색만으로 구분하지 않는다.
 */
import * as React from "react";
import { riskTone } from "@/lib/risk";
import { cn } from "@/lib/utils";

/** 가로 막대 (단일 계열) */
export function BarList({
  data,
  max,
  emptyLabel = "표시할 자료가 없습니다",
  onSelect,
}: {
  data: { key: string; label: string; value: number; note?: string }[];
  max?: number;
  emptyLabel?: string;
  onSelect?: (key: string) => void;
}) {
  const peak = max ?? Math.max(1, ...data.map((d) => d.value));
  if (data.length === 0) return <p className="py-6 text-center text-sm text-muted-foreground">{emptyLabel}</p>;

  return (
    <div className="space-y-2.5">
      {data.map((d) => (
        <div
          key={d.key}
          className={cn("group grid grid-cols-[7.5rem_1fr_2.5rem] items-center gap-2", onSelect && "cursor-pointer")}
          onClick={() => onSelect?.(d.key)}
          title={`${d.label} · ${d.value}건${d.note ? ` (${d.note})` : ""}`}
        >
          <span className="truncate text-sm">{d.label}</span>
          <div className="h-2 rounded-full bg-[#e3e8ea]">
            <div
              className="h-2 rounded-full bg-[#00a875] transition-[width] group-hover:opacity-80"
              style={{ width: `${Math.max(2, (d.value / peak) * 100)}%` }}
            />
          </div>
          <span className="text-right text-sm font-bold tabular-nums">{d.value}</span>
        </div>
      ))}
    </div>
  );
}

/** 5×4 위험성 분포 — 칸 색은 건수가 아니라 위험 정도(빨강·노랑·초록), 숫자가 건수 */
export function RiskHeatmap({
  counts,
  likelihoodMax = 5,
  severityMax = 4,
  selected,
  onSelect,
}: {
  counts: Map<string, number>;
  likelihoodMax?: number;
  severityMax?: number;
  selected?: string | null;
  onSelect?: (key: string | null) => void;
}) {
  const severities = Array.from({ length: severityMax }, (_, i) => severityMax - i);
  const likelihoods = Array.from({ length: likelihoodMax }, (_, i) => i + 1);

  return (
    <div className="overflow-x-auto">
      <div
        className="grid gap-1"
        style={{ gridTemplateColumns: `1.5rem repeat(${likelihoodMax}, minmax(0, 1fr))` }}
      >
        {severities.map((s) => (
          <React.Fragment key={s}>
            <div className="flex items-center justify-end pr-1 text-xs text-muted-foreground tabular-nums">{s}</div>
            {likelihoods.map((p) => {
              const key = `${p}-${s}`;
              const n = counts.get(key) ?? 0;
              const isSel = selected === key;
              return (
                <button
                  key={key}
                  type="button"
                  disabled={n === 0}
                  onClick={() => onSelect?.(isSel ? null : key)}
                  title={`가능성 ${p} × 중대성 ${s} = 위험성 ${p * s} · ${n}건`}
                  className={cn(
                    "grid h-10 place-content-center rounded-md text-[15px] font-extrabold tabular-nums transition-all",
                    riskTone(p * s),
                    n === 0 ? "opacity-40" : "hover:brightness-95",
                    isSel && "ring-2 ring-ink",
                  )}
                >
                  {n || ""}
                </button>
              );
            })}
          </React.Fragment>
        ))}
        <div />
        {likelihoods.map((p) => (
          <div key={p} className="pt-1 text-center text-xs text-muted-foreground tabular-nums">
            {p}
          </div>
        ))}
      </div>
      <div className="mt-2 flex justify-between text-xs text-muted-foreground">
        <span>세로: 중대성(강도)</span>
        <span>가로: 가능성(빈도)</span>
      </div>
    </div>
  );
}

/** 개선 완료율 고리 — 홈에 끼운 고리(작업허가서 대시보드와 같은 모양) */
export function DoneRing({ value, size }: { value: number; size: number }) {
  const r = size / 2 - 14, len = 2 * Math.PI * r, mid = size / 2;
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} role="img" aria-label={`개선 완료 ${value}%`} className="shrink-0">
      <circle cx={mid} cy={mid} r={r} fill="none" stroke="#e3e8ea" strokeWidth="22" />
      <circle cx={mid} cy={mid} r={r} fill="none" stroke="#00a875" strokeWidth="16" strokeDasharray={`${(len * value) / 100} ${len}`} transform={`rotate(-90 ${mid} ${mid})`} />
      <text x={mid} y={mid} dy="0.36em" textAnchor="middle" fontSize={size / 5.5} fontWeight="800" fill="#1e272d">{value}%</text>
    </svg>
  );
}

/** 진행률 단계 색 — 완료 초록 · 80% 이상 파랑 · 50% 이상 주황 · 그 아래 빨강 */
export const gaugeColor = (v: number) => (v >= 100 ? "#00a875" : v >= 80 ? "#3b6fd8" : v >= 50 ? "#e08a00" : "#d64545");

/** 반원 계기판 — 공정 하나의 개선 진행률(평가 목록). 100%는 정말 다 끝났을 때만 나오게 호출하는 쪽에서 내림한 값을 준다 */
export function Gauge({ value, className }: { value: number | null; className?: string }) {
  const len = Math.PI * 26;
  return (
    <svg viewBox="0 0 68 40" role="img" aria-label={value === null ? "평가 항목 없음" : `개선 ${value}%`} className={className}>
      <path d="M8 36a26 26 0 0 1 52 0" fill="none" stroke="#e3e8ea" strokeWidth="9" />
      {!!value && <path d="M8 36a26 26 0 0 1 52 0" fill="none" stroke={gaugeColor(value)} strokeWidth="9" strokeDasharray={`${(len * value) / 100} ${len}`} />}
      <text x="34" y="36" textAnchor="middle" fontSize={value === 100 ? 12.5 : 14} letterSpacing={value === 100 ? -0.4 : 0} fontWeight="800" fill="#1e272d">{value === null ? "-" : `${value}%`}</text>
    </svg>
  );
}
