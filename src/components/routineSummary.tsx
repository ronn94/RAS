/**
 * TBM · 일일교육 요약본(2026-12-30) — 휴대폰에서 A4 서식 대신 먼저 보여 준다. 작업평가 요약과 같은 짜임이다.
 * PC 화면과 인쇄물은 원본 서식 그대로다.
 */
import { Check, TriangleAlert } from "lucide-react";
import type { SignGuard } from "@/components/signGuard";
import { InfoCard, SUMMARY_CARD, SignCard, makeSlot } from "@/components/docSummary";
import { TBM_PMIS_ITEMS, educationCounts, educationMinutes, educationTopicLines, tbmMeasureLines, type Education, type Tbm } from "@/lib/routine";
import { useStore } from "@/store";
import { cn } from "@/lib/utils";

type SignProps = { guard: SignGuard; canSign: boolean; onSign: (target: string, image: string | null) => Promise<void> };
const H2 = "px-0.5 pt-2 text-base font-extrabold";

export function TbmSummary({ tbm: v, canSign, onSign, guard }: { tbm: Tbm } & SignProps) {
  const { settings } = useStore();
  const risks = settings.tbmRisks.filter((r) => v.risks.includes(r.key));
  const measures = tbmMeasureLines(v, settings.tbmRisks);
  const internal = v.participants.filter((p) => !p.external);
  const external = v.participants.filter((p) => p.external);
  const bad = TBM_PMIS_ITEMS.filter((x) => v.pmis[x.key] === x.second);
  const blank = TBM_PMIS_ITEMS.filter((x) => v.pmis[x.key] !== x.first && v.pmis[x.key] !== x.second);
  const info: [string, string][] = [
    ["장소", v.location === "기타" ? `기타(${v.otherLocation})` : v.location],
    ["작업유형", v.workTypes.join(" · ")],
    ["리더", v.leaderName],
    ["인원", [internal.length && `우리 직원 ${internal.length}명`, external.length && `외부업체 ${external.length}명`].filter(Boolean).join(" · ")],
    ["작업날짜", v.sameWorkDate ? "TBM 일자와 같음" : "TBM 일자와 다름"],
    ["평가·교육", v.riskAssessmentDone ? "실시함" : "실시 안 함"],
  ];
  return (
    <div className="no-print space-y-3">
      <SignCard
        slots={[
          makeSlot("leader", "TBM 리더", v.leaderName, v.leaderSign),
          ...internal.map((p) => makeSlot(p.id, "참석자 (우리 직원)", p.name, p.sign)),
          ...external.map((p) => makeSlot(p.id, "외부업체 참석자", p.name, p.sign)),
        ]}
        canSign={canSign}
        onSign={onSign}
        guard={guard}
      />
      <InfoCard title="TBM 개요" info={info} />

      <h2 className={H2}>위험요인과 안전대책</h2>
      {risks.map((r) => {
        const mine = measures.filter((m) => m.key.startsWith(`${r.key}:`) || m.key.startsWith(`${r.key}#`));
        return (
          <section key={r.key} className={cn(SUMMARY_CARD, "py-3.5")} aria-label={r.label}>
            <h3 className="font-extrabold break-keep">{r.label}</h3>
            <ul className="mt-2 space-y-1.5 text-[15px]">
              {mine.map((m) => (
                <li key={m.key} className="flex gap-2 leading-snug">
                  <Check className="mt-0.5 size-4 shrink-0 text-[#00a875]" />
                  <span className="min-w-0 break-keep wrap-anywhere">{m.text}</span>
                </li>
              ))}
              {!mine.length && <li className="text-sm text-muted-foreground">고른 안전대책이 없습니다</li>}
            </ul>
          </section>
        );
      })}
      {!risks.length && <p className={cn(SUMMARY_CARD, "py-3.5 text-sm text-muted-foreground")}>고른 위험요인이 없습니다</p>}

      <section className={cn(SUMMARY_CARD, "py-4")} aria-label="작업자 상태">
        <div className="flex items-center justify-between gap-2">
          <h2 className="text-base font-extrabold">작업자 상태 (PMIS)</h2>
          {!bad.length && !blank.length && <span className="inline-flex shrink-0 items-center gap-1 text-sm font-bold text-accent-foreground"><Check className="size-4" />모두 이상 없음</span>}
        </div>
        {(bad.length > 0 || blank.length > 0) && (
          <ul className="mt-2 space-y-1.5 text-[15px]">
            {bad.map((x) => <li key={x.key} className="flex gap-2 leading-snug font-bold text-[#a91f1f]"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{x.label}: {x.second}</li>)}
            {blank.length > 0 && <li className="text-sm text-muted-foreground">표시하지 않은 항목 {blank.length}개</li>}
          </ul>
        )}
        {v.removalPerson.trim() && <p className="mt-2 text-[15px] break-keep wrap-anywhere"><span className="text-muted-foreground">퇴거조치자</span> <b>{v.removalPerson}</b></p>}
      </section>
    </div>
  );
}

export function EducationSummary({ education: v, canSign, onSign, guard }: { education: Education } & SignProps) {
  const { settings } = useStore();
  const n = educationCounts(v, settings.staff.length);
  const minutes = educationMinutes(v);
  const topics = educationTopicLines(v);
  const info: [string, string][] = [
    ["장소", v.place],
    ["실시자", [v.instructorName, v.instructorRole].filter(Boolean).join(" · ")],
    ["시간", minutes > 0 ? `${minutes}분` : ""],
    ["구분", v.category],
    ["인원", `대상 ${n.target}명 · 실시 ${n.done}명 · 미실시 ${n.undone}명`],
    ["목표", v.goal],
    ["자료", v.materials.join(" · ")],
  ];
  return (
    <div className="no-print space-y-3">
      <SignCard slots={v.attendees.map((a) => makeSlot(a.id, a.dept || "참석자", a.name, a.sign))} canSign={canSign} onSign={onSign} guard={guard} />
      <InfoCard title="교육 개요" info={info} />
      <section className={cn(SUMMARY_CARD, "py-4")} aria-label="교육내용">
        <h2 className="mb-2.5 text-base font-extrabold">교육내용</h2>
        <ol className="space-y-2.5 text-[15px]">
          {topics.map((t, i) => (
            <li key={i} className="flex gap-2.5 leading-snug">
              <span className="w-5 shrink-0 text-right font-bold tabular-nums text-muted-foreground">{i + 1}</span>
              <span className="min-w-0 break-keep wrap-anywhere">
                {t.text}
                {t.note.trim() && <span className="mt-0.5 block text-sm text-[#a91f1f]">{t.note}</span>}
              </span>
            </li>
          ))}
          {!topics.length && <li className="text-sm text-muted-foreground">적은 교육내용이 없습니다</li>}
        </ol>
      </section>
      {v.remark.trim() && (
        <section className={cn(SUMMARY_CARD, "py-4")} aria-label="특이사항">
          <h2 className="mb-1.5 text-base font-extrabold">특이사항</h2>
          <p className="text-[15px] leading-snug break-keep wrap-anywhere whitespace-pre-line">{v.remark}</p>
        </section>
      )}
    </div>
  );
}
