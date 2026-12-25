/**
 * 서버 데이터 접근 — Cloudflare Worker API(worker/index.ts)를 호출한다.
 * D1(assessments·hazardInfos·settings)과 R2(사진)가 정본이며, 브라우저는
 * 더 이상 데이터를 들고 있지 않는다(로그인만 하면 어느 기기에서도 같은 자료를 본다).
 *
 * IndexedDB 시절(src/lib/localdb.ts)과 함수 시그니처를 최대한 맞춰서
 * store.tsx 쪽 변경을 최소화했다. 사진만 예외 — 서버가 id를 발급하므로
 * putPhoto(id, blob) 대신 uploadPhoto(blob) → id 형태다.
 */
import type { NearMiss } from "./nearMiss";
import type { Assessment, HazardInfo, Inspection, PriorityAction, StopWork, Survey, Training } from "./types";
import type { AnnualPlan } from "./annualPlan";
import type { CertReview } from "./certReview";
import type { JobAssessment } from "./jobAssessment";
import { isEducation, withRoutineDefaults, type RoutineDoc } from "./routine";
import { withDefaults, type AppSettings } from "./settings";

/** 세션이 끊겼을 때(401) store.tsx가 로그인 화면으로 되돌릴 수 있도록 알린다.
   (namespace import로 가져온 `let` export는 외부에서 재대입할 수 없으므로 setter를 둔다) */
let onUnauthorized: (() => void) | null = null;
export const setOnUnauthorized = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await fetch(`/api${path}`, {
    ...init,
    credentials: "same-origin",
    headers: { "content-type": "application/json", ...init?.headers },
  });
  if (res.status === 401) {
    onUnauthorized?.();
    throw new Error("로그인이 필요합니다.");
  }
  if (!res.ok) {
    const text = await res.text().catch(() => "");
    throw new Error(`서버 요청에 실패했습니다 (${res.status}) ${text}`.trim());
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

/* ── 평가표 ─────────────────────────────────────────────── */
export const listAssessments = () => api<Assessment[]>("/assessments");
export const putAssessment = (a: Assessment) => {
  const body = JSON.stringify(a);
  // 창을 닫는 순간의 저장도 끝까지 가게 한다(브라우저가 64KB까지만 허용 — 한글은 글자당 3바이트)
  return api<Assessment>(`/assessments/${a.id}`, { method: "PUT", body, keepalive: body.length < 20000 });
};
export const deleteAssessment = (id: string) => api(`/assessments/${id}`, { method: "DELETE" });

/* ── 유해·위험 정보 ─────────────────────────────────────── */
export const listHazardInfos = () => api<HazardInfo[]>("/hazardinfos");
export const putHazardInfo = (h: HazardInfo) =>
  api<HazardInfo>(`/hazardinfos/${h.id}`, { method: "PUT", body: JSON.stringify(h) });
export const deleteHazardInfo = (id: string) => api(`/hazardinfos/${id}`, { method: "DELETE" });

/* ── 순회점검 조사표 ────────────────────────────────────── */
export const listInspections = () => api<Inspection[]>("/inspections");
export const putInspection = (v: Inspection) =>
  api<Inspection>(`/inspections/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteInspection = (id: string) => api(`/inspections/${id}`, { method: "DELETE" });

/* ── 의견청취 설문지 ────────────────────────────────────── */
export const listSurveys = () => api<Survey[]>("/surveys");
export const putSurvey = (v: Survey) => api<Survey>(`/surveys/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteSurvey = (id: string) => api(`/surveys/${id}`, { method: "DELETE" });

/* ── 작업중지권 · 우선조치권 ────────────────────────────── */
export const listStopWorks = () => api<StopWork[]>("/stopworks");
export const putStopWork = (v: StopWork) =>
  api<StopWork>(`/stopworks/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteStopWork = (id: string) => api(`/stopworks/${id}`, { method: "DELETE" });

export const listPriorityActions = () => api<PriorityAction[]>("/priorityactions");
export const putPriorityAction = (v: PriorityAction) =>
  api<PriorityAction>(`/priorityactions/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deletePriorityAction = (id: string) => api(`/priorityactions/${id}`, { method: "DELETE" });

/* ── 이력 관리 · 회의·교육 실시서 ───────────────────────── */
export const listTrainings = () => api<Training[]>("/trainings");
export const putTraining = (v: Training) =>
  api<Training>(`/trainings/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteTraining = (id: string) => api(`/trainings/${id}`, { method: "DELETE" });

/**
 * 참석자 한 명의 서명만 남긴다(문서 전체를 덮어쓰지 않는다) — 게스트도 쓸 수 있는
 * 유일한 쓰기 경로다. image가 null이면 서명을 지운다. 갱신된 문서를 돌려준다.
 */
export const signTraining = (id: string, attendeeId: string, image: string | null) =>
  api<Training>(`/trainings/${id}/sign`, { method: "POST", body: JSON.stringify({ attendeeId, image }) });

/* ── 이력 관리 · 연간계획표 ─────────────────────────────── */
export const listAnnualPlans = () => api<AnnualPlan[]>("/annualplans");
export const putAnnualPlan = (v: AnnualPlan) =>
  api<AnnualPlan>(`/annualplans/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteAnnualPlan = (id: string) => api(`/annualplans/${id}`, { method: "DELETE" });

/* ── 이력 관리 · 정기·사후심사 ──────────────────────────── */
export const listNearMisses = () => api<NearMiss[]>("/nearmisses");
export const putNearMiss = (v: NearMiss) => api<NearMiss>(`/nearmisses/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteNearMiss = (id: string) => api(`/nearmisses/${id}`, { method: "DELETE" });
export const listCertReviews = () => api<CertReview[]>("/certreviews");
export const putCertReview = (v: CertReview) =>
  api<CertReview>(`/certreviews/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteCertReview = (id: string) => api(`/certreviews/${id}`, { method: "DELETE" });

/* ── 작업 위험성평가 ───────────────────────────────────── */
export const listJobAssessments = () => api<JobAssessment[]>("/jobassessments");
export const putJobAssessment = (v: JobAssessment) =>
  api<JobAssessment>(`/jobassessments/${v.id}`, { method: "PUT", body: JSON.stringify(v) });
export const deleteJobAssessment = (id: string) => api(`/jobassessments/${id}`, { method: "DELETE" });

/** 서명 하나만 남긴다 — 실시서와 같은 규칙(게스트도 쓸 수 있는 유일한 쓰기).
 * target은 참여자 id, 또는 평가자·승인자를 가리키는 "evaluator"/"approver" */
export const signJobAssessment = (id: string, target: string, image: string | null) =>
  api<JobAssessment>(`/jobassessments/${id}/sign`, {
    method: "POST",
    body: JSON.stringify({ target, image }),
  });

/* ── 상시평가 (TBM · 일일교육) ─────────────────────────── */
export const listRoutines = async () => (await api<RoutineDoc[]>("/routineassessments")).map(withRoutineDefaults);
export const putRoutine = async (v: RoutineDoc) =>
  withRoutineDefaults(await api<RoutineDoc>(`/routineassessments/${v.id}`, { method: "PUT", body: JSON.stringify(v) }));
export const deleteRoutine = (id: string) => api(`/routineassessments/${id}`, { method: "DELETE" });

/** target은 참석자 id, 또는 TBM 리더를 가리키는 "leader" */
export const signRoutine = async (id: string, target: string, image: string | null) =>
  withRoutineDefaults(
    await api<RoutineDoc>(`/routineassessments/${id}/sign`, {
      method: "POST",
      body: JSON.stringify({ target, image }),
    }),
  );

/* ── 푸시 알림 구독 ──────────────────────────────────────── */
export const getPushVapidKey = () => api<{ publicKey: string }>("/push/vapid-key");
export const putPushSubscription = (sub: PushSubscriptionJSON) =>
  api("/push/subscribe", { method: "POST", body: JSON.stringify(sub) });
export const deletePushSubscription = (endpoint: string) =>
  api("/push/subscribe", { method: "DELETE", body: JSON.stringify({ endpoint }) });
export const sendTestPush = () => api<{ sent: number; removed: number }>("/push/test", { method: "POST" });

/** 비고='설문'인 옛 평가표 행을 설문지로 등록한다 — 몇 번을 눌러도 안전하다(이미 등록된 건 자동 건너뜀) */
export const backfillSurveysFromNotes = () =>
  api<{ registered: number; skipped: number }>("/admin/backfill-surveys", { method: "POST" });

/* ── 설정 ───────────────────────────────────────────────── */
export const loadSettings = () =>
  api<Partial<AppSettings> | null>("/settings").then(withDefaults);
export const saveSettings = (v: AppSettings) => api("/settings", { method: "PUT", body: JSON.stringify(v) });

/* ── 마지막 백업 시각 — 서버 데이터가 아니라 '이 기기에서 마지막으로
   내려받기를 눌렀는지'를 나타내는 로컬 UI 상태라 localStorage에 둔다 */
const LAST_BACKUP_KEY = "ras.lastBackup";
export const getLastBackup = async (): Promise<number | undefined> => {
  const v = localStorage.getItem(LAST_BACKUP_KEY);
  return v ? Number(v) : undefined;
};
export const setLastBackup = async (t: number) => {
  localStorage.setItem(LAST_BACKUP_KEY, String(t));
};

/* ── 사진 ───────────────────────────────────────────────── */
/** BP 안전포털 보기 화면(/view/job?vt=…)에서는 보기 토큰으로 그 문서의 서명 그림만 연다 */
const VIEW_TOKEN = typeof window !== "undefined" && window.location.pathname === "/view/job" ? new URLSearchParams(window.location.search).get("vt") ?? "" : "";
export const photoUrl = (id: string) => (VIEW_TOKEN ? `/api/view/photo/${id}?vt=${encodeURIComponent(VIEW_TOKEN)}` : `/api/photos/${id}`);

export async function uploadPhoto(blob: Blob): Promise<string> {
  const res = await fetch("/api/photos", {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": blob.type || "image/jpeg" },
    body: blob,
  });
  if (res.status === 401) {
    onUnauthorized?.();
    throw new Error("로그인이 필요합니다.");
  }
  if (!res.ok) throw new Error(`사진 업로드에 실패했습니다 (${res.status})`);
  const data = (await res.json()) as { id: string };
  return data.id;
}
export const deletePhoto = (id: string) => api(`/photos/${id}`, { method: "DELETE" });

/* ── 백업 ───────────────────────────────────────────────── */
export const exportBackup = () => api<unknown>("/backup").then((v) => JSON.stringify(v, null, 2));

export async function importBackup(json: string): Promise<number> {
  const data = JSON.parse(json);
  const res = await api<{ assessments: number }>("/backup/restore", {
    method: "POST",
    body: JSON.stringify(data),
  });
  return res.assessments;
}

/* ── 저장소 사용량 ──────────────────────────────────────── */
export async function storageUsage() {
  const { photoBytes } = await api<{ photoCount: number; photoBytes: number }>("/storage");
  return { usage: photoBytes, quota: 0 };
}

/* ── 고아 사진 정리 ─────────────────────────────────────── */
export async function cleanupOrphanPhotos(): Promise<number> {
  const [
    assessments,
    inspections,
    surveys,
    stopWorks,
    priorityActions,
    trainings,
    jobAssessments,
    routines,
    annualPlans,
    certReviews,
    nearMisses,
  ] = await Promise.all([
    listAssessments(),
    listInspections(),
    listSurveys(),
    listStopWorks(),
    listPriorityActions(),
    listTrainings(),
    listJobAssessments(),
    listRoutines(),
    listAnnualPlans(),
    listCertReviews(),
    // 아차사고 제보의 사진·서명도 반드시 센다 — 빠뜨리면 정리 때 지워진다
    listNearMisses(), // 실패하면 정리를 통째로 멈춘다(빈 목록으로 보면 사진이 지워진다)
  ]);
  const usedNearMiss = nearMisses.flatMap((v) => [v.beforePhoto, v.afterPhoto, ...(v.morePhotos ?? []), v.donePhoto, v.sign].filter((x): x is string => !!x));
  const used: string[] = [...usedNearMiss];
  for (const a of assessments) {
    for (const r of a.rows) {
      if (r.beforePhoto) used.push(r.beforePhoto);
      if (r.afterPhoto) used.push(r.afterPhoto);
    }
  }
  // 순회점검·설문지 사진도 반드시 세야 한다 — 빠뜨리면 정리 때 통째로 지워진다
  for (const i of inspections) {
    for (const it of i.items) if (it.photo) used.push(it.photo);
  }
  for (const v of surveys) used.push(...v.photos);
  // 작업중지·우선조치는 **서명 이미지도 R2 사진**이다 — 빠뜨리면 서명이 통째로 지워진다
  for (const v of stopWorks) {
    used.push(...v.photos);
    if (v.requesterSign) used.push(v.requesterSign);
  }
  for (const v of priorityActions) {
    used.push(...v.photos);
    if (v.issuerSign) used.push(v.issuerSign);
    if (v.coopSign) used.push(v.coopSign);
  }
  // 회의·교육 실시서는 참석자 수만큼 서명 이미지가 달린다 — 반드시 함께 센다
  for (const v of trainings) {
    used.push(...v.photos);
    for (const a of v.attendees) if (a.sign) used.push(a.sign);
  }
  // 작업평가도 참여자 서명이 사람 수만큼 있고, 평가자·승인자 서명도 참여자와 별개 칸이다
  for (const v of jobAssessments) {
    for (const p of v.participants) if (p.sign) used.push(p.sign);
    if (v.evaluatorSign) used.push(v.evaluatorSign);
    if (v.approvedBySign) used.push(v.approvedBySign);
    for (const r of v.rows) if (r.ownerSign) used.push(r.ownerSign);
  }
  // 상시평가도 서명이 R2 사진이다 — TBM은 리더+참석자, 일일교육은 참석자 명단
  for (const v of routines) {
    if (isEducation(v)) {
      for (const a of v.attendees) if (a.sign) used.push(a.sign);
    } else {
      if (v.leaderSign) used.push(v.leaderSign);
      for (const p of v.participants) if (p.sign) used.push(p.sign);
    }
  }
  // 연간계획표 행에 붙인 증빙 PDF도 R2에 있다 — 빠뜨리면 정리 때 함께 지워진다
  for (const v of annualPlans) {
    for (const r of v.rows) if (r.attachment) used.push(r.attachment.id);
  }
  // 정기·사후심사의 결과서 PDF도 같은 이유로 반드시 센다
  for (const v of certReviews) {
    if (v.attachment) used.push(v.attachment.id);
  }
  const { removed } = await api<{ removed: number }>("/photos/cleanup", {
    method: "POST",
    body: JSON.stringify({ used }),
  });
  return removed;
}

/* ── 전체 초기화 ────────────────────────────────────────── */
export async function wipeAll() {
  await api("/wipe", { method: "POST" });
}
