/**
 * 문서가 쓰는 사진·서명·첨부 PDF의 id를 모두 센다 — **백업과 고아 사진 정리가 이 목록 하나를 같이 쓴다.**
 * 예전엔 두 곳에 따로 있어 백업에서만 빠진 것이 생겼다(2026-12-25: 상시평가 서명, 작업평가 평가자·승인자·담당자
 * 서명, 연간계획표·인정심사 첨부). 새 서식이나 사진 칸을 만들면 여기에만 더한다.
 * 서버가 준 문서를 그대로 받으므로(기본값 보정 전) 배열이 없을 수 있다고 보고 읽는다.
 */
import type { AnnualPlan } from "./annualPlan";
import type { CertReview } from "./certReview";
import type { JobAssessment } from "./jobAssessment";
import type { NearMiss } from "./nearMiss";
import type { Education, RoutineDoc, Tbm } from "./routine";
import type { Assessment, HazardInfo, Inspection, PriorityAction, StopWork, Survey, Training } from "./types";

export type AllDocs = {
  assessments: Assessment[];
  hazardInfos: HazardInfo[];
  inspections: Inspection[];
  surveys: Survey[];
  stopWorks: StopWork[];
  priorityActions: PriorityAction[];
  trainings: Training[];
  annualPlans: AnnualPlan[];
  jobAssessments: JobAssessment[];
  routines: RoutineDoc[];
  certReviews: CertReview[];
  nearMisses: NearMiss[];
};

export function usedPhotoIds(d: AllDocs): string[] {
  const ids: (string | undefined)[] = [];
  for (const a of d.assessments) for (const r of a.rows ?? []) ids.push(r.beforePhoto, r.afterPhoto);
  for (const v of d.inspections) for (const it of v.items ?? []) ids.push(it.photo);
  for (const v of d.surveys) ids.push(...(v.photos ?? []));
  for (const v of d.stopWorks) ids.push(...(v.photos ?? []), v.requesterSign);
  for (const v of d.priorityActions) ids.push(...(v.photos ?? []), v.issuerSign, v.coopSign);
  for (const v of d.trainings) ids.push(...(v.photos ?? []), ...(v.attendees ?? []).map((a) => a.sign));
  for (const v of d.jobAssessments)
    ids.push(v.evaluatorSign, v.approvedBySign, ...(v.participants ?? []).map((p) => p.sign), ...(v.rows ?? []).map((r) => r.ownerSign));
  // 상시평가 — TBM은 리더+참석자, 일일교육은 참석자 명단
  for (const v of d.routines as (Partial<Tbm> & Partial<Education>)[])
    ids.push(v.leaderSign, ...(v.participants ?? []).map((p) => p.sign), ...(v.attendees ?? []).map((a) => a.sign));
  for (const v of d.annualPlans) for (const r of v.rows ?? []) ids.push(r.attachment?.id);
  for (const v of d.certReviews) ids.push(v.attachment?.id);
  for (const v of d.nearMisses) ids.push(v.beforePhoto, v.afterPhoto, ...(v.morePhotos ?? []), v.donePhoto, v.sign);
  return [...new Set(ids.filter((x): x is string => !!x))];
}
