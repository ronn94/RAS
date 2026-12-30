/**
 * 작업 위험성평가 요약본(2026-12-24) — 휴대폰에서 A4 서식 대신 먼저 보여 준다.
 * 위: 서명(아직 안 한 사람만, 끝난 사람은 접어 둠) · 작업 개요 / 아래: 작업 순서대로 위험과 조치.
 * PC 화면과 인쇄물은 원본 서식 그대로다.
 */
import * as React from "react";
import { Check, ChevronDown } from "lucide-react";
import type { SignGuard } from "@/components/signGuard";
import { InfoCard, SUMMARY_CARD, SignCard, makeSlot, type SummarySlot } from "@/components/docSummary";
import { FINISH_ITEMS, PRE_JOB_ITEMS, type JobAssessment, type JobNoSign, type JobRow } from "@/lib/jobAssessment";
import { NO_ROSTER, noSignMap } from "@/lib/noSign";
import { getRiskThreshold, riskOf, riskTone } from "@/lib/risk";
import { cn } from "@/lib/utils";

const CARD = SUMMARY_CARD;
const MORE = "-my-2 flex min-h-11 items-center gap-1 text-sm font-bold text-accent-foreground";

/** 서명 자리를 평가자 → 내부 → 외부 → 담당자 → 승인자 순서로 모은다 */
function slotsOf(job: JobAssessment, none: Map<string, JobNoSign>): SummarySlot[] {
  const make = (...a: Parameters<typeof makeSlot>) => ({ ...makeSlot(...a), why: none.get(a[0]) });
  const people = (external: boolean, role: string) =>
    job.participants.filter((p) => !!p.external === external).map((p) => make(p.id, role, p.name, p.sign));
  return [
    make("evaluator", "평가자", job.evaluator, job.evaluatorSign),
    ...people(false, "내부 참여자"),
    ...people(true, "외부 참여자"),
    ...job.rows.filter((r) => r.owner.trim()).map((r) => make(`row:${r.id}`, `${r.stepName || "작업"} 담당자`, r.owner, r.ownerSign)),
    make("approver", "승인자", job.approvedBy, job.approvedBySign),
  ];
}

export function JobSummary({
  job,
  canSign,
  onSign,
  guard,
  footer,
}: {
  footer?: React.ReactNode;
  job: JobAssessment;
  canSign: boolean;
  onSign: (target: string, image: string | null) => Promise<void>;
  guard: SignGuard;
}) {
  const internal = job.participants.filter((p) => !p.external).length;
  const external = job.participants.length - internal;
  const info: [string, string][] = [
    ["장소", [job.mainCategory, job.subCategory].filter(Boolean).join(" · ")],
    ["설비", job.detailCategory],
    ["평가자", job.evaluator],
    ["인원", [internal && `내부 ${internal}명`, external && `외부 ${external}명`].filter(Boolean).join(" · ")],
  ];
  let no = 0;

  return (
    <div className="no-print space-y-3">
      <SignCard roster={noSignMap(job).get(NO_ROSTER)} footer={footer} slots={slotsOf(job, noSignMap(job))} canSign={canSign} onSign={onSign} guard={guard} />
      <InfoCard title="작업 개요" info={info} />

      <h2 className="px-0.5 pt-2 text-base font-extrabold">작업 순서</h2>
      <ol className="space-y-3">
        <Step mark={<Check className="size-4" />} tone={PRE_JOB_ITEMS.every((x) => job.preJobs.includes(x)) ? "done" : "wait"}>
          <CheckList title="작업 전 준비" items={PRE_JOB_ITEMS} on={job.preJobs} />
        </Step>
        {job.rows.map((r, i) =>
          r.kind === "finish" ? (
            <Step key={r.id} mark={<Check className="size-4" />} tone="wait" last={i === job.rows.length - 1}>
              <CheckList title="작업 완료" items={FINISH_ITEMS} on={r.finishItems}>
                <OwnerLine row={r} />
              </CheckList>
            </Step>
          ) : (
            <Step key={r.id} mark={++no} tone="num" last={i === job.rows.length - 1}>
              <StepCard row={r} />
            </Step>
          ),
        )}
      </ol>
    </div>
  );
}

/** 왼쪽 번호와 세로선 + 오른쪽 카드 */
function Step({ mark, tone, last, children }: { mark: React.ReactNode; tone: "done" | "num" | "wait"; last?: boolean; children: React.ReactNode }) {
  return (
    <li className="relative flex gap-3">
      {!last && <span aria-hidden className="absolute top-4 -bottom-7 left-[15px] w-0.5 bg-[#cbd2d6]" />}
      <span className={cn("relative grid size-8 shrink-0 place-content-center rounded-full text-sm font-extrabold text-white tabular-nums", tone === "done" ? "bg-[#00a875]" : tone === "num" ? "bg-ink" : "bg-[#74828a]")}>{mark}</span>
      <div className={cn(CARD, "min-w-0 flex-1 py-3")}>{children}</div>
    </li>
  );
}

function CheckList({ title, items, on, children }: { title: string; items: readonly string[]; on: string[]; children?: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const n = items.filter((x) => on.includes(x)).length;
  return (
    <>
      <button type="button" aria-expanded={open} onClick={() => setOpen((v) => !v)} className="-my-1.5 flex min-h-11 w-full items-center gap-2 text-left">
        <span className="flex-1 font-extrabold">{title}</span>
        <span className={cn("text-sm font-bold tabular-nums", n === items.length ? "text-accent-foreground" : "text-[#b04a00]")}>{n} / {items.length} 확인</span>
        <ChevronDown className={cn("size-4 text-muted-foreground transition-transform", open && "rotate-180")} />
      </button>
      {open && (
        <ul className="mt-2 space-y-1.5 text-[15px]">
          {items.map((x) => {
            const ok = on.includes(x);
            return (
              <li key={x} className={cn("flex gap-2 leading-snug", !ok && "text-muted-foreground")}>
                {ok ? <Check className="mt-0.5 size-4 shrink-0 text-[#00a875]" /> : <span className="mt-0.5 size-4 shrink-0 rounded-sm border border-field" />}
                <span className="min-w-0 break-keep wrap-anywhere">{x}{!ok && <span className="sr-only"> (확인 안 함)</span>}</span>
              </li>
            );
          })}
        </ul>
      )}
      {children}
    </>
  );
}

function OwnerLine({ row }: { row: JobRow }) {
  if (!row.owner.trim() && !row.opinion.trim()) return null;
  return (
    <div className="mt-2 space-y-1 text-sm text-muted-foreground">
      {row.owner.trim() && <p>담당 {row.owner} · {row.ownerSign ? "서명 완료" : "서명 전"}</p>}
      {row.opinion.trim() && <p className="break-keep wrap-anywhere whitespace-pre-line">의견 {row.opinion}</p>}
    </div>
  );
}

const SHOWN = 3;
function StepCard({ row }: { row: JobRow }) {
  const [all, setAll] = React.useState(false);
  const risk = riskOf(row.p, row.s);
  const post = riskOf(row.p2, row.s2);
  const tone = riskTone(risk).split(" ").pop();
  const over = risk !== null && risk >= getRiskThreshold();
  const actions = [...row.actions, ...row.customActions].filter((a) => a.trim());
  const ppes = [...row.ppes, row.ppeEtc].filter((x) => x?.trim());
  const more = actions.length - SHOWN;
  return (
    <>
      <div className="flex items-start gap-2">
        <h3 className="min-w-0 flex-1 pt-0.5 font-extrabold break-keep wrap-anywhere">{row.stepName || "작업 순서 미입력"}</h3>
        <span aria-label={risk === null ? "위험성 미입력" : `위험성 ${risk}점`} className={cn("grid h-7 min-w-9 shrink-0 place-content-center rounded-lg px-2 font-extrabold tabular-nums", riskTone(risk))}>{risk ?? "-"}</span>
      </div>
      {row.factor.trim() && <p className={cn("mt-1 text-[15px] font-bold break-keep wrap-anywhere", tone)}>{row.factor}</p>}
      {over && <p className="mt-0.5 text-sm font-bold text-[#a91f1f]">허용 불가능</p>}
      <ul className="mt-2 space-y-1.5 text-[15px]">
        {(all ? actions : actions.slice(0, SHOWN)).map((a, i) => (
          <li key={i} className="flex gap-2 leading-snug">
            <Check className="mt-0.5 size-4 shrink-0 text-[#00a875]" />
            <span className="min-w-0 break-keep wrap-anywhere">{a}</span>
          </li>
        ))}
        {!actions.length && <li className="text-sm text-muted-foreground">체크한 조치가 없습니다</li>}
      </ul>
      {(row.measure.trim() || post !== null) && (
        <div className="mt-2.5 rounded-xl bg-muted/60 px-3 py-2 text-[15px]">
          <div className="flex items-center gap-2 text-sm font-bold">
            <span className="flex-1">감소대책</span>
            {post !== null && <span className={cn("rounded-md px-1.5 py-0.5 tabular-nums", riskTone(post))}>조치 후 {post}</span>}
          </div>
          {row.measure.trim() && <p className="mt-0.5 leading-snug break-keep wrap-anywhere whitespace-pre-line">{row.measure}</p>}
        </div>
      )}
      {(ppes.length > 0 || more > 0) && (
        <div className="mt-2 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm break-keep wrap-anywhere text-muted-foreground">{ppes.join(" · ")}</p>
          {more > 0 && (
            <button type="button" aria-expanded={all} onClick={() => setAll((v) => !v)} className={cn(MORE, "shrink-0")}>
              {all ? "접기" : `조치 ${more}개 더`}
            </button>
          )}
        </div>
      )}
      <OwnerLine row={row} />
    </>
  );
}
