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
import { usedPhotoIds, type AllDocs } from "./photoRefs";
import { withRoutineDefaults, type RoutineDoc } from "./routine";
import { withDefaults, type AppSettings } from "./settings";

/** 세션이 끊겼을 때(401) store.tsx가 로그인 화면으로 되돌릴 수 있도록 알린다.
   (namespace import로 가져온 `let` export는 외부에서 재대입할 수 없으므로 setter를 둔다) */
let onUnauthorized: (() => void) | null = null;
export const setOnUnauthorized = (fn: (() => void) | null) => {
  onUnauthorized = fn;
};

export async function api<T>(path: string, init?: RequestInit): Promise<T> {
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
    // 서버가 까닭을 적어 보냈으면 그 말만 보여 준다
    let why = "";
    try { why = String((JSON.parse(text) as { error?: unknown }).error ?? ""); } catch { /* JSON이 아니다 */ }
    throw new Error(why || `서버 요청에 실패했습니다 (${res.status}) ${text}`.trim());
  }
  if (pendingDeletes.size && init?.method === "PUT") void retryDeletes();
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
/** 제보 하트 — 제보별 수, 내가 누른 제보, 누를 수 있는 접속인가(이름으로 로그인) */
export type Hearts = { counts: Record<string, number>; mine: string[]; can: boolean };
export const listHearts = () => api<Hearts>("/nearmisses/hearts");
export const heartNearMiss = (id: string, on: boolean) => api<{ on: boolean; count: number }>(`/nearmisses/${id}/heart`, { method: "PUT", body: JSON.stringify({ on }) });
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
export const noSignJobAssessment = (id: string, targets: string[], reason: string | null) =>
  api<JobAssessment>(`/jobassessments/${id}/no-sign`, { method: "POST", body: JSON.stringify({ targets, reason }) });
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
export const hasPushSubscription = (endpoint: string) => api<{ on: boolean }>(`/push/subscribe?endpoint=${encodeURIComponent(endpoint)}`);
/** 직원 서명 알림(관리자) — 알림을 켠 직원, 지금 보내기 */
export const listAlertStaff = () => api<{ names: string[] }>("/push/staff");
export const sendSignAlertNow = () => api<{ sent: number; left: number }>("/push/staff", { method: "POST" });
export const sendTestPush = () => api<{ sent: number; removed: number }>("/push/test", { method: "POST" });

/** 비고='설문'인 옛 평가표 행을 설문지로 등록한다 — 몇 번을 눌러도 안전하다(이미 등록된 건 자동 건너뜀) */
export const backfillSurveysFromNotes = () =>
  api<{ registered: number; skipped: number }>("/admin/backfill-surveys", { method: "POST" });

/* ── 설정 ───────────────────────────────────────────────── */
export const loadSettings = () =>
  api<Partial<AppSettings> | null>("/settings").then(withDefaults);
/** 바뀐 항목만 보낸다 — 전체를 보내면 다른 기기에서 방금 바꾼 항목을 옛 값으로 덮는다 */
export const patchSettings = (p: Partial<AppSettings>) => api("/settings", { method: "PATCH", body: JSON.stringify(p) });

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
/** 문서가 아직 쓰고 있어 서버가 남겨 둔 사진 — 문서를 저장한 뒤 다시 지운다. 끝내 못 지운 것은 백업 화면의 '정리'가 치운다 */
const pendingDeletes = new Set<string>();
export async function deletePhoto(id: string): Promise<void> {
  const { kept } = await api<{ kept?: boolean }>(`/photos/${id}`, { method: "DELETE" });
  if (kept) pendingDeletes.add(id);
  else pendingDeletes.delete(id);
}
const retryDeletes = () => Promise.allSettled([...pendingDeletes].map(deletePhoto));

/* ── 백업 ───────────────────────────────────────────────────
   서버 한 번의 요청으로 사진까지 다 모으면 사진이 수백 장일 때 끝나지 않는다(2026-12-25, 714장에서 실패 확인).
   그래서 서버는 문서만 주고, 사진은 여기서 몇 장씩 나눠 받아 파일 하나로 묶는다. 복원도 나눠 올린다. */
type Progress = (done: number, total: number) => void;

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((ok, no) => {
    const r = new FileReader();
    r.onload = () => ok(r.result as string);
    r.onerror = () => no(r.error);
    r.readAsDataURL(b);
  });

/** 사진 한 장. 서버에 원본이 없으면(404) null, 연결 문제는 두 번 더 해 보고 그래도 안 되면 백업을 멈춘다 */
async function fetchPhoto(id: string): Promise<string | null> {
  for (let n = 0; ; n++) {
    try {
      const res = await fetch(`/api/photos/${id}`, { credentials: "same-origin" });
      if (res.status === 404) return null;
      if (res.status === 401) onUnauthorized?.();
      if (!res.ok) throw new Error(`사진을 받지 못했습니다 (${res.status})`);
      return await blobToDataUrl(await res.blob());
    } catch (e) {
      if (n >= 2) throw e;
      await new Promise((r) => setTimeout(r, 600 * (n + 1)));
    }
  }
}

/** missing은 문서에는 적혀 있는데 서버에 원본이 없는 사진 수 */
export async function exportBackup(onProgress?: Progress): Promise<{ file: Blob; docs: number; photos: number; missing: number }> {
  const data = await api<AllDocs & { version: number }>("/backup/docs");
  const ids = usedPhotoIds(data);
  const head = JSON.stringify(data);
  const parts: string[] = [head.slice(0, -1), ',"photos":{'];
  let next = 0, done = 0, photos = 0;
  onProgress?.(0, ids.length);
  await Promise.all(
    Array.from({ length: 6 }, async () => {
      while (next < ids.length) {
        const id = ids[next++];
        const url = await fetchPhoto(id);
        if (url) parts.push(`${photos++ ? "," : ""}${JSON.stringify(id)}:${JSON.stringify(url)}`);
        onProgress?.(++done, ids.length);
      }
    }),
  );
  parts.push("}}");
  const docs = Object.values(data).reduce<number>((n, v) => n + (Array.isArray(v) ? v.length : 0), 0);
  return { file: new Blob(parts, { type: "application/json" }), docs, photos, missing: ids.length - photos };
}

/** 사진을 먼저 나눠 올리고 문서를 마지막에 넣는다 — 도중에 끊겨도 사진 없는 문서가 남지 않는다 */
export async function importBackup(json: string, onProgress?: Progress): Promise<number> {
  const { photos = {}, ...docs } = JSON.parse(json) as { photos?: Record<string, string> };
  const send = (body: unknown) => api<{ docs: number }>("/backup/restore", { method: "POST", body: JSON.stringify(body) });
  const entries = Object.entries(photos);
  onProgress?.(0, entries.length);
  for (let i = 0; i < entries.length; ) {
    const chunk: [string, string][] = [];
    for (let size = 0; i < entries.length && chunk.length < 20 && (!chunk.length || size + entries[i][1].length < 6_000_000); i++) {
      chunk.push(entries[i]);
      size += entries[i][1].length;
    }
    await send({ photos: Object.fromEntries(chunk) });
    onProgress?.(i, entries.length);
  }
  return (await send(docs)).docs;
}

/* ── 저장소 사용량 ──────────────────────────────────────── */
export async function storageUsage() {
  const { photoBytes } = await api<{ photoCount: number; photoBytes: number }>("/storage");
  return { usage: photoBytes, quota: 0 };
}

/* ── 고아 사진 정리 ─────────────────────────────────────── */
export async function cleanupOrphanPhotos(): Promise<number> {
  // 하나라도 못 읽으면 정리를 통째로 멈춘다(빈 목록으로 보면 쓰는 사진이 지워진다)
  const used = usedPhotoIds(await api<AllDocs>("/backup/docs"));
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
