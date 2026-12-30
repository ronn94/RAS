/**
 * 내 서명함(2026-12-30) — 문서에 적힌 이름이 로그인한 이름과 같고 아직 비어 있는 서명 칸.
 * target은 store의 sign 함수에 넘기는 값 그대로다(완성본 화면의 서명 칸과 같다).
 */
import { approverSignEnabled, type JobAssessment } from "@/lib/jobAssessment";
import { isEducation, type RoutineDoc } from "@/lib/routine";
import { nameKey } from "@/lib/signRule";
import type { Training } from "@/lib/types";

export type MySlot = { target: string; label: string };
export type MySign = {
  id: string; from: "job" | "routine" | "training"; kind: string; title: string; date: string; info: [string, string][]; slots: MySlot[];
};

const norm = nameKey;

export function findMySigns(name: string, d: { jobs: JobAssessment[]; routines: RoutineDoc[]; trainings: Training[] }, skipLocked: boolean): MySign[] {
  const me = norm(name);
  if (!me) return [];
  const mine = (n?: string, sign?: string) => !sign && norm(n) === me;
  const out: MySign[] = [];
  const add = (x: MySign, locked?: boolean) => { if (x.slots.length && !(locked && skipLocked)) out.push(x); };

  for (const v of d.jobs) {
    const slots: MySlot[] = [];
    if (mine(v.evaluator, v.evaluatorSign)) slots.push({ target: "evaluator", label: "평가자" });
    for (const p of v.participants) if (!p.undecided && mine(p.name, p.sign)) slots.push({ target: p.id, label: "참여자" });
    for (const r of v.rows) if (mine(r.owner, r.ownerSign)) slots.push({ target: `row:${r.id}`, label: "담당자" });
    // 승인자는 평가자가 서명한 뒤에만 서명할 수 있다 — 그 전에는 목록에 올리지 않는다
    if (approverSignEnabled(v) && mine(v.approvedBy, v.approvedBySign)) slots.push({ target: "approver", label: "승인자" });
    const work = [v.mainCategory, v.subCategory, v.detailCategory].filter(Boolean).join(" · ");
    add({ id: v.id, from: "job", kind: "작업평가", title: v.content || work || "(작업내용 없음)", date: v.date, info: [["작업", work], ["부서", v.team], ["평가자", v.evaluator]], slots }, v.locked);
  }
  for (const v of d.routines) {
    if (isEducation(v)) {
      add({ id: v.id, from: "routine", kind: "일일교육", title: v.title || "일일교육", date: v.date, info: [["시간", [v.startTime, v.endTime].filter(Boolean).join(" ~ ")], ["장소", v.place], ["실시자", v.instructorName]],
        slots: v.attendees.filter((a) => mine(a.name, a.sign)).map((a) => ({ target: a.id, label: "참석자" })) }, v.locked);
      continue;
    }
    const slots: MySlot[] = mine(v.leaderName, v.leaderSign) ? [{ target: "leader", label: "TBM 리더" }] : [];
    for (const p of v.participants) if (mine(p.name, p.sign)) slots.push({ target: p.id, label: "참석자" });
    const work = [...v.workNames, v.workDescription].filter(Boolean).join(", ");
    add({ id: v.id, from: "routine", kind: "TBM", title: work || "TBM", date: v.date, info: [["시각", v.time], ["장소", v.location === "기타" ? v.otherLocation : v.location], ["리더", v.leaderName]], slots }, v.locked);
  }
  for (const v of d.trainings)
    add({ id: v.id, from: "training", kind: v.kind, title: v.kind === "공람표" ? "위험성평가 결과 공람" : v.kind, date: v.date, info: [["장소", v.kind === "공람표" ? v.facility ?? "" : v.place], [v.kind === "공람표" ? "평가자" : "강사", v.instructor], ["내용", v.eduContent || v.meetContent]],
      slots: v.attendees.filter((a) => mine(a.name, a.sign)).map((a) => ({ target: a.id, label: "참석자" })) }, v.locked);
  return out.sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

/** "참여자, 담당자 2곳" */
export function slotText(slots: MySlot[]): string {
  const n = new Map<string, number>();
  for (const s of slots) n.set(s.label, (n.get(s.label) ?? 0) + 1);
  return [...n].map(([k, c]) => (c > 1 ? `${k} ${c}곳` : k)).join(", ");
}
