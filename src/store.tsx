import * as React from "react";
import * as db from "@/lib/db";
import { reassignCodes, setRiskThreshold } from "@/lib/risk";
import {
  emptyAssessment,
  emptyHazardInfo,
  emptyInspection,
  emptyPriorityAction,
  emptyStopWork,
  emptySurvey,
  emptyTraining,
  nextDocNo,
  type Assessment,
  type HazardInfo,
  type Inspection,
  type PriorityAction,
  type RiskItem,
  type StopWork,
  type Survey,
  type Training,
  type TrainingKind,
} from "@/lib/types";
import { emptyAnnualPlan, copyPlanForYear, type AnnualPlan } from "@/lib/annualPlan";
import type { CertReview } from "@/lib/certReview";
import { emptyJobAssessment, type JobAssessment } from "@/lib/jobAssessment";
import { emptyEducation, emptyTbm, type Education, type RoutineDoc, type Tbm } from "@/lib/routine";
import { DEFAULT_SETTINGS, type AppSettings } from "@/lib/settings";
import type { Identity } from "@/lib/auth";


type Ctx = {
  /** 자료 전체를 받는 중 */
  loading: boolean;
  /** 대시보드·제보에 필요한 자료(설정·평가표·유해위험정보·설문지·작업중지)를 받는 중 */
  coreLoading: boolean;
  error: string | null;
  unauthorized: boolean;
  identity: Identity;
  /** role==="admin" 이거나, 게스트인데 설정에서 해당 권한을 켠 경우 true */
  canEdit: boolean;
  canDelete: boolean;
  canUploadPhoto: boolean;
  assessments: Assessment[];
  reload: () => Promise<void>;
  createAssessment: () => Promise<Assessment>;
  saveAssessment: (a: Assessment) => Promise<void>;
  removeAssessment: (id: string) => Promise<void>;
  updateRow: (assessmentId: string, rowId: string, patch: Partial<RiskItem>) => Promise<void>;
  hazardInfos: HazardInfo[];
  settings: AppSettings;
  updateSettings: (patch: Partial<AppSettings>) => Promise<void>;
  lastBackup: number | null;
  markBackedUp: () => Promise<void>;
  createHazardInfo: () => Promise<HazardInfo>;
  saveHazardInfo: (h: HazardInfo) => Promise<void>;
  removeHazardInfo: (id: string) => Promise<void>;
  inspections: Inspection[];
  createInspection: () => Promise<Inspection>;
  saveInspection: (v: Inspection) => Promise<void>;
  removeInspection: (id: string) => Promise<void>;
  surveys: Survey[];
  createSurvey: () => Survey;
  saveSurvey: (v: Survey) => Promise<void>;
  removeSurvey: (id: string) => Promise<void>;
  /** 게스트가 설문지를 쓸 수 있는가 (관리자는 항상 true) */
  canSurvey: boolean;
  stopWorks: StopWork[];
  createStopWork: () => StopWork;
  saveStopWork: (v: StopWork) => Promise<void>;
  removeStopWork: (id: string) => Promise<void>;
  /** 게스트가 작업중지 요청서를 낼 수 있는가 (관리자는 항상 true) */
  canStopWork: boolean;
  priorityActions: PriorityAction[];
  createPriorityAction: () => PriorityAction;
  savePriorityAction: (v: PriorityAction) => Promise<void>;
  removePriorityAction: (id: string) => Promise<void>;
  trainings: Training[];
  createTraining: (kind: TrainingKind) => Training;
  saveTraining: (v: Training) => Promise<void>;
  removeTraining: (id: string) => Promise<void>;
  /** 참석자 한 명의 서명만 바꾼다 — 게스트도 할 수 있는 유일한 쓰기다 */
  signTraining: (id: string, attendeeId: string, image: string | null) => Promise<Training>;
  annualPlans: AnnualPlan[];
  /** 그 해 계획표를 만든다 — 지난해 것이 있으면 계획·대상·목표를 그대로 가져온다 */
  createAnnualPlan: (year: number) => AnnualPlan;
  saveAnnualPlan: (v: AnnualPlan) => Promise<void>;
  removeAnnualPlan: (id: string) => Promise<void>;
  jobAssessments: JobAssessment[];
  createJobAssessment: () => JobAssessment;
  saveJobAssessment: (v: JobAssessment) => Promise<void>;
  removeJobAssessment: (id: string) => Promise<void>;
  /** 참여자 한 명의 서명만 바꾼다 — 게스트도 할 수 있는 유일한 쓰기다 */
  signJobAssessment: (id: string, target: string, image: string | null) => Promise<JobAssessment>;
  /** 서명을 받을 수 없는 칸에 사유를 남기거나(reason) 되돌린다(null) — 관리자만 */
  noSignJobAssessment: (id: string, targets: string[], reason: string | null) => Promise<void>;
  /** 게스트가 작업평가를 등록·수정·서명할 수 있는가 (관리자는 항상 true) */
  canJobAssessment: boolean;
  /** 상시평가 — TBM과 일일교육이 kind로만 갈려 한 목록에 함께 담긴다 */
  routines: RoutineDoc[];
  createTbm: () => Tbm;
  createEducation: () => Education;
  saveRoutine: (v: RoutineDoc) => Promise<void>;
  removeRoutine: (id: string) => Promise<void>;
  signRoutine: (id: string, target: string, image: string | null) => Promise<RoutineDoc>;
  /** 게스트가 TBM을 등록·수정·서명할 수 있는가 (관리자는 항상 true) */
  canRoutine: boolean;
  /** 게스트가 일일교육을 등록·수정·삭제할 수 있는가 — 기본은 꺼져 있어 관리자만 된다.
   * 서명은 이 값과 무관하게 canRoutine을 그대로 쓴다(참석자가 직접 서명하는 것) */
  canEducationWrite: boolean;
  /** 이력 관리 · 정기·사후심사 — 관리자 전용 기록이라 별도 게스트 권한 없이 canEdit/canDelete를 그대로 쓴다 */
  certReviews: CertReview[];
  saveCertReview: (v: CertReview) => Promise<void>;
  removeCertReview: (id: string) => Promise<void>;
};

/* ── 이관으로 묶인 항목 동기화 ────────────────────────────────
   작업중지권을 위험성평가표로 이관하면 둘은 **같은 사건**이다. 한쪽만 고치면
   근거가 어긋나므로 양쪽을 함께 맞춘다(사진은 복사하지 않고 같은 id를 공유한다).

   되먹임(무한 저장)이 나지 않도록 규칙이 둘 있다:
   1) 동기화는 saveX를 다시 부르지 않고 db에 직접 쓴다 — 서로를 호출하면 끝없이 돈다
   2) 값이 실제로 달라졌을 때만 쓴다 — 같은 값이면 아무것도 하지 않는다 */

/** 평가표 행 → 작업중지권. 바뀔 게 없으면 null */
function stopWorkFromRow(v: StopWork, row: RiskItem): StopWork | null {
  const next: StopWork = {
    ...v,
    subProcess: row.subProcess,
    reason: row.hazard,
    result: row.measure,
    orderManager: row.owner || v.orderManager,
    photos: [row.beforePhoto ?? "", row.afterPhoto ?? ""],
  };
  const same =
    next.subProcess === v.subProcess &&
    next.reason === v.reason &&
    next.result === v.result &&
    next.orderManager === v.orderManager &&
    next.photos[0] === (v.photos[0] ?? "") &&
    next.photos[1] === (v.photos[1] ?? "");
  return same ? null : next;
}

/** 작업중지권 → 평가표 행. 바뀔 게 없으면 null */
function rowFromStopWork(row: RiskItem, v: StopWork): RiskItem | null {
  const next: RiskItem = {
    ...row,
    subProcess: v.subProcess,
    hazard: v.reason,
    measure: v.result,
    owner: v.orderManager || row.owner,
    beforePhoto: v.photos[0] || undefined,
    afterPhoto: v.photos[1] || undefined,
  };
  const same =
    next.subProcess === row.subProcess &&
    next.hazard === row.hazard &&
    next.measure === row.measure &&
    next.owner === row.owner &&
    next.beforePhoto === (row.beforePhoto || undefined) &&
    next.afterPhoto === (row.afterPhoto || undefined);
  return same ? null : next;
}

/** 평가표 행 → 설문지. 바뀔 게 없으면 null */
function surveyFromRow(v: Survey, row: RiskItem): Survey | null {
  const next: Survey = {
    ...v,
    subProcess: row.subProcess,
    hazardClass: row.hazardClass || v.hazardClass,
    hazardCode: row.hazardCode || v.hazardCode,
    hazard: row.hazard,
    p: row.p,
    s: row.s,
    measure: row.measure,
    dueDate: row.dueDate,
    // 자리(0=개선 전, 1=개선 후)를 지킨다 — 빈 칸을 빼면 개선 후 사진이 개선 전 자리로 밀린다. 뒤쪽 빈 칸만 뺀다
    photos: row.afterPhoto ? [row.beforePhoto ?? "", row.afterPhoto] : row.beforePhoto ? [row.beforePhoto] : [],
  };
  const same =
    next.subProcess === v.subProcess &&
    next.hazardClass === v.hazardClass &&
    next.hazardCode === v.hazardCode &&
    next.hazard === v.hazard &&
    next.p === v.p &&
    next.s === v.s &&
    next.measure === v.measure &&
    next.dueDate === v.dueDate &&
    (next.photos[0] ?? "") === (v.photos[0] ?? "") &&
    (next.photos[1] ?? "") === (v.photos[1] ?? "");
  return same ? null : next;
}

/** 설문지 → 평가표 행. 바뀔 게 없으면 null */
function rowFromSurvey(row: RiskItem, v: Survey): RiskItem | null {
  const next: RiskItem = {
    ...row,
    subProcess: v.subProcess,
    hazardClass: v.hazardClass || row.hazardClass,
    hazardCode: v.hazardCode || row.hazardCode,
    hazard: v.hazard,
    p: v.p,
    s: v.s,
    measure: v.measure,
    dueDate: v.dueDate,
    beforePhoto: v.photos[0] || undefined,
    afterPhoto: v.photos[1] || undefined,
  };
  const same =
    next.subProcess === row.subProcess &&
    next.hazardClass === row.hazardClass &&
    next.hazardCode === row.hazardCode &&
    next.hazard === row.hazard &&
    next.p === row.p &&
    next.s === row.s &&
    next.measure === row.measure &&
    next.dueDate === row.dueDate &&
    next.beforePhoto === (row.beforePhoto || undefined) &&
    next.afterPhoto === (row.afterPhoto || undefined);
  return same ? null : next;
}

export const StoreContext = React.createContext<Ctx | null>(null);

export function StoreProvider({ identity, children }: { identity: Identity; children: React.ReactNode }) {
  const [assessments, setAssessments] = React.useState<Assessment[]>([]);
  const [hazardInfos, setHazardInfos] = React.useState<HazardInfo[]>([]);
  const [inspections, setInspections] = React.useState<Inspection[]>([]);
  const [surveys, setSurveys] = React.useState<Survey[]>([]);
  const [stopWorks, setStopWorks] = React.useState<StopWork[]>([]);
  const [priorityActions, setPriorityActions] = React.useState<PriorityAction[]>([]);
  const [trainings, setTrainings] = React.useState<Training[]>([]);
  const [annualPlans, setAnnualPlans] = React.useState<AnnualPlan[]>([]);
  const [jobAssessments, setJobAssessments] = React.useState<JobAssessment[]>([]);
  const [routines, setRoutines] = React.useState<RoutineDoc[]>([]);
  const [certReviews, setCertReviews] = React.useState<CertReview[]>([]);
  const [settings, setSettings] = React.useState<AppSettings>(DEFAULT_SETTINGS);
  const [lastBackup, setLastBackup] = React.useState<number | null>(null);
  const [loading, setLoading] = React.useState(true);
  const [coreLoading, setCoreLoading] = React.useState(true);
  const [error, setError] = React.useState<string | null>(null);
  const [unauthorized, setUnauthorized] = React.useState(false);
  /** 저장 콜백 안에서 최신 목록을 보기 위한 참조 — 의존성 배열이 늘어나 콜백이 매번 새로 만들어지는 것을 막는다 */
  const stopWorksRef = React.useRef<StopWork[]>([]);
  stopWorksRef.current = stopWorks;
  const surveysRef = React.useRef<Survey[]>([]);
  surveysRef.current = surveys;
  const assessmentsRef = React.useRef<Assessment[]>([]);
  assessmentsRef.current = assessments;

  /** 평가표 저장은 한 줄로 세운다 — 앞 저장이 늦어져 나중 저장을 덮어쓰는 일이 없게 */
  const saveQueue = React.useRef<Promise<unknown>>(Promise.resolve());
  const putInOrder = React.useCallback((a: Assessment) => {
    const run = saveQueue.current.then(() => db.putAssessment(a));
    saveQueue.current = run.catch(() => undefined);
    return run;
  }, []);
  /** 고위험군 화면에서 고친 평가표 — 화면에는 바로 반영하고, 서버에는 입력을 멈추면 한 번만 보낸다(평가표 id → 예약) */
  const pendingRows = React.useRef(new Map<string, number>());
  const rowFailed = React.useRef(false);
  const syncRef = React.useRef<(a: Assessment) => Promise<void>>(async () => undefined);
  const flushRow = React.useCallback(async (id: string) => {
    window.clearTimeout(pendingRows.current.get(id));
    if (!pendingRows.current.delete(id)) return;
    const a = assessmentsRef.current.find((x) => x.id === id);
    if (!a) return;
    try {
      await putInOrder(a);
      await syncRef.current(a);
      if (rowFailed.current) {
        rowFailed.current = false;
        setError(null);
      }
    } catch (e) {
      rowFailed.current = true;
      // 못 보낸 것은 남겨 둔다 — '다시 시도'나 다음 입력 때 다시 보낸다
      if (!pendingRows.current.has(id)) pendingRows.current.set(id, 0);
      throw e;
    }
  }, [putInOrder]);
  const flushRows = React.useCallback(() => Promise.all([...pendingRows.current.keys()].map(flushRow)), [flushRow]);
  /** 창을 닫거나 다른 앱으로 넘어갈 때 — 아직 보내지 않은 것을 바로 보낸다 */
  React.useEffect(() => {
    const leave = () => {
      if (document.visibilityState === "hidden") flushRows().catch(() => undefined);
    };
    document.addEventListener("visibilitychange", leave);
    return () => document.removeEventListener("visibilitychange", leave);
  }, [flushRows]);

  const reload = React.useCallback(async () => {
    try {
      await flushRows(); // 아직 보내지 않은 입력을 옛 자료로 덮지 않게 먼저 보낸다
      // 한꺼번에 받는다(2026-12-24) — 하나씩 차례로 받으면 목록이 5초쯤 늦게 떴다
      const core = [
        db.loadSettings().then((s) => {
          setRiskThreshold(s.risk.threshold);
          setSettings(s);
        }),
        db.listAssessments().then(setAssessments),
        db.listHazardInfos().then(setHazardInfos),
        db.listSurveys().then(setSurveys),
        db.listStopWorks().then(setStopWorks),
      ];
      const rest = [
        db.listInspections().then(setInspections),
        db.listPriorityActions().then(setPriorityActions),
        db.listTrainings().then(setTrainings),
        db.listAnnualPlans().then(setAnnualPlans),
        db.listJobAssessments().then(setJobAssessments),
        db.listRoutines().then(setRoutines),
        db.listCertReviews().then(setCertReviews),
        db.getLastBackup().then((v) => setLastBackup(v ?? null)),
      ];
      // 대시보드·제보에 필요한 다섯 가지가 오면 나머지(작업평가 등 큰 자료)를 기다리지 않고 보여 준다
      const coreDone = Promise.all(core).then(() => setCoreLoading(false));
      await Promise.all([coreDone, ...rest]);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "서버에 연결하지 못했습니다");
    } finally {
      setLoading(false);
      setCoreLoading(false);
    }
  }, [flushRows]);

  React.useEffect(() => {
    void reload();
  }, [reload]);

  React.useEffect(() => {
    // 세션이 끊기면(쿠키 만료 등) db.ts가 여기로 알려준다 — 로그인 화면으로 되돌린다
    db.setOnUnauthorized(() => setUnauthorized(true));
    return () => db.setOnUnauthorized(null);
  }, []);

  /** 평가표에서 바뀐 내용을 이관된 작업중지권 문서에 밀어 넣는다 */
  const syncStopWorksFrom = React.useCallback(async (a: Assessment) => {
    const linked = stopWorksRef.current.filter((v) => v.movedTo?.assessmentId === a.id);
    for (const v of linked) {
      const row = a.rows.find((r) => r.id === v.movedTo?.rowId);
      if (!row) continue; // 행을 지웠으면 '이관됨'이 저절로 풀린다 — 손대지 않는다
      const next = stopWorkFromRow(v, row);
      if (!next) continue;
      await db.putStopWork(next);
      setStopWorks((prev) => prev.map((x) => (x.id === next.id ? { ...next, updatedAt: Date.now() } : x)));
    }
  }, []);

  /** 평가표에서 바뀐 내용을 이관된 설문지 문서에 밀어 넣는다 */
  const syncSurveysFrom = React.useCallback(async (a: Assessment) => {
    const linked = surveysRef.current.filter((v) => v.movedTo?.assessmentId === a.id);
    for (const v of linked) {
      const row = a.rows.find((r) => r.id === v.movedTo?.rowId);
      if (!row) continue; // 행을 지웠으면 '이관됨'이 저절로 풀린다 — 손대지 않는다
      const next = surveyFromRow(v, row);
      if (!next) continue;
      await db.putSurvey(next);
      setSurveys((prev) => prev.map((x) => (x.id === next.id ? { ...next, updatedAt: Date.now() } : x)));
    }
  }, []);

  const saveAssessment = React.useCallback(
    async (a: Assessment) => {
      const withCodes = reassignCodes(a);
      // 같은 평가표를 통째로 저장하므로 예약해 둔 저장은 필요 없다
      window.clearTimeout(pendingRows.current.get(a.id));
      pendingRows.current.delete(a.id);
      await putInOrder(withCodes);
      setAssessments((prev) => {
        const next = prev.some((x) => x.id === withCodes.id)
          ? prev.map((x) => (x.id === withCodes.id ? { ...withCodes, updatedAt: Date.now() } : x))
          : [{ ...withCodes, updatedAt: Date.now() }, ...prev];
        return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
      });
      await syncStopWorksFrom(withCodes);
      await syncSurveysFrom(withCodes);
    },
    [syncStopWorksFrom, syncSurveysFrom, putInOrder],
  );
  syncRef.current = async (a) => {
    await syncStopWorksFrom(a);
    await syncSurveysFrom(a);
  };

  const createAssessment = React.useCallback(async () => {
    const base = emptyAssessment();
    const a: Assessment = {
      ...base,
      facility: settings.org.facility,
      approver: { ...settings.org.approver },
    };
    await saveAssessment(a);
    return a;
  }, [saveAssessment, settings.org]);

  const removeAssessment = React.useCallback(async (id: string) => {
    await db.deleteAssessment(id);
    setAssessments((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const updateRow = React.useCallback(
    async (assessmentId: string, rowId: string, patch: Partial<RiskItem>) => {
      const next = assessmentsRef.current.map((a) =>
        a.id === assessmentId
          ? { ...reassignCodes({ ...a, rows: a.rows.map((r) => (r.id === rowId ? { ...r, ...patch } : r)) }), updatedAt: Date.now() }
          : a,
      );
      assessmentsRef.current = next; // 다음 입력이 화면 갱신보다 먼저 와도 앞 입력이 빠지지 않게
      setAssessments(next);
      window.clearTimeout(pendingRows.current.get(assessmentId));
      pendingRows.current.set(
        assessmentId,
        window.setTimeout(() => {
          flushRow(assessmentId).catch((e) => setError(`고친 내용을 저장하지 못했습니다. ${e instanceof Error ? e.message : ""}`));
        }, 500),
      );
    },
    [flushRow],
  );

  const saveHazardInfo = React.useCallback(async (h: HazardInfo) => {
    await db.putHazardInfo(h);
    setHazardInfos((prev) => {
      const next = prev.some((x) => x.id === h.id)
        ? prev.map((x) => (x.id === h.id ? { ...h, updatedAt: Date.now() } : x))
        : [{ ...h, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });
  }, []);

  const createHazardInfo = React.useCallback(async () => {
    const h: HazardInfo = { ...emptyHazardInfo(), facility: settings.org.facility };
    await saveHazardInfo(h);
    return h;
  }, [saveHazardInfo, settings.org]);

  const removeHazardInfo = React.useCallback(async (id: string) => {
    await db.deleteHazardInfo(id);
    setHazardInfos((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveInspection = React.useCallback(async (v: Inspection) => {
    await db.putInspection(v);
    setInspections((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });
  }, []);

  const createInspection = React.useCallback(async () => {
    const v: Inspection = { ...emptyInspection(settings.org.dept), facility: settings.org.facility };
    await saveInspection(v);
    return v;
  }, [saveInspection, settings.org]);

  const removeInspection = React.useCallback(async (id: string) => {
    await db.deleteInspection(id);
    setInspections((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveSurvey = React.useCallback(async (v: Survey) => {
    await db.putSurvey(v);
    setSurveys((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });

    // 이관된 건이면 평가표 행도 같이 맞춘다(반대 방향)
    const link = v.movedTo;
    if (!link) return;
    const a = assessmentsRef.current.find((x) => x.id === link.assessmentId);
    const row = a?.rows.find((r) => r.id === link.rowId);
    if (!a || !row) return;
    const nextRow = rowFromSurvey(row, v);
    if (!nextRow) return;
    const updated = reassignCodes({ ...a, rows: a.rows.map((r) => (r.id === nextRow.id ? nextRow : r)) });
    await putInOrder(updated);
    setAssessments((prev) => prev.map((x) => (x.id === updated.id ? { ...updated, updatedAt: Date.now() } : x)));
  }, []);

  /** 새 설문지는 화면에서만 만든다 — '제출'을 눌러야 saveSurvey로 서버에 등록된다 */
  const createSurvey = React.useCallback(() => emptySurvey(), []);

  const removeSurvey = React.useCallback(async (id: string) => {
    await db.deleteSurvey(id);
    setSurveys((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveStopWork = React.useCallback(async (v: StopWork) => {
    await db.putStopWork(v);
    setStopWorks((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });

    // 이관된 건이면 평가표 행도 같이 맞춘다(반대 방향)
    const link = v.movedTo;
    if (!link) return;
    const a = assessmentsRef.current.find((x) => x.id === link.assessmentId);
    const row = a?.rows.find((r) => r.id === link.rowId);
    if (!a || !row) return;
    const nextRow = rowFromStopWork(row, v);
    if (!nextRow) return;
    const updated = reassignCodes({ ...a, rows: a.rows.map((r) => (r.id === nextRow.id ? nextRow : r)) });
    await putInOrder(updated);
    setAssessments((prev) => prev.map((x) => (x.id === updated.id ? { ...updated, updatedAt: Date.now() } : x)));
  }, []);

  /** 설문지와 같이 화면에서만 만들고 '등록'을 눌러야 서버에 남는다.
      접수번호는 그 해에 이미 쓴 번호 다음을 미리 채운다(고칠 수 있다). */
  const createStopWork = React.useCallback(
    () => emptyStopWork(nextDocNo(stopWorks), settings.org.orgName || settings.org.facility),
    [stopWorks, settings.org],
  );

  const removeStopWork = React.useCallback(async (id: string) => {
    await db.deleteStopWork(id);
    setStopWorks((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const savePriorityAction = React.useCallback(async (v: PriorityAction) => {
    await db.putPriorityAction(v);
    setPriorityActions((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });
  }, []);

  const createPriorityAction = React.useCallback(
    () => emptyPriorityAction(nextDocNo(priorityActions), settings.org.dept, settings.org.facility),
    [priorityActions, settings.org],
  );

  const removePriorityAction = React.useCallback(async (id: string) => {
    await db.deletePriorityAction(id);
    setPriorityActions((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveTraining = React.useCallback(async (draft: Training) => {
    const v = await db.putTraining(draft); // 그새 받은 서명까지 담긴 서버 것을 쓴다
    setTrainings((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });
  }, []);

  /** 설문지·작업중지권과 같이 화면에서만 만들고 '등록'을 눌러야 서버에 남는다 */
  const createTraining = React.useCallback(
    (kind: TrainingKind) => emptyTraining(kind, { approver: settings.org.approver, facility: settings.org.facility }),
    [settings.org.approver, settings.org.facility],
  );

  const removeTraining = React.useCallback(async (id: string) => {
    await db.deleteTraining(id);
    setTrainings((prev) => prev.filter((x) => x.id !== id));
  }, []);

  /** 서버가 서명 한 칸만 바꾼 문서를 돌려주므로 그대로 갈아 끼운다 */
  const signTraining = React.useCallback(async (id: string, attendeeId: string, image: string | null) => {
    const next = await db.signTraining(id, attendeeId, image);
    setTrainings((prev) => prev.map((x) => (x.id === next.id ? next : x)));
    return next; // 화면이 들고 있는 사본도 같이 맞출 수 있게 돌려준다
  }, []);

  const saveAnnualPlan = React.useCallback(async (v: AnnualPlan) => {
    await db.putAnnualPlan(v);
    setAnnualPlans((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.year - x.year);
    });
  }, []);

  /** 지난해 계획을 그대로 가져와 실적만 비운다 — 해마다 계획이 크게 바뀌지 않기 때문 */
  const createAnnualPlan = React.useCallback(
    (year: number) => {
      const prev = [...annualPlans].filter((p) => p.year < year).sort((a, b) => b.year - a.year)[0];
      return prev ? copyPlanForYear(prev, year) : emptyAnnualPlan(year, settings.org.approver);
    },
    [annualPlans, settings.org.approver],
  );

  const removeAnnualPlan = React.useCallback(async (id: string) => {
    await db.deleteAnnualPlan(id);
    setAnnualPlans((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const saveJobAssessment = React.useCallback(async (draft: JobAssessment) => {
    const v = await db.putJobAssessment(draft); // 그새 받은 서명까지 담긴 서버 것을 쓴다
    setJobAssessments((prev) => {
      const next = prev.some((x) => x.id === v.id)
        ? prev.map((x) => (x.id === v.id ? { ...v, updatedAt: Date.now() } : x))
        : [{ ...v, updatedAt: Date.now() }, ...prev];
      return [...next].sort((x, y) => y.updatedAt - x.updatedAt);
    });
  }, []);

  /** 다른 서식과 같이 화면에서만 만들고 '등록'을 눌러야 서버에 남는다 */
  const createJobAssessment = React.useCallback(
    () => emptyJobAssessment({ approver: settings.org.approver, process: settings.processes[0] }),
    [settings.org.approver, settings.processes],
  );

  const removeJobAssessment = React.useCallback(async (id: string) => {
    await db.deleteJobAssessment(id);
    setJobAssessments((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const signJobAssessment = React.useCallback(async (id: string, target: string, image: string | null) => {
    const next = await db.signJobAssessment(id, target, image);
    setJobAssessments((prev) => prev.map((x) => (x.id === next.id ? next : x)));
    return next;
  }, []);

  const noSignJobAssessment = React.useCallback(async (id: string, targets: string[], reason: string | null) => {
    const next = await db.noSignJobAssessment(id, targets, reason);
    setJobAssessments((prev) => prev.map((x) => (x.id === next.id ? next : x)));
  }, []);

  /* ── 상시평가 ─────────────────────────────────────────── */
  const saveRoutine = React.useCallback(async (draft: RoutineDoc) => {
    const v = await db.putRoutine(draft); // 그새 받은 서명까지 담긴 서버 것을 쓴다
    setRoutines((prev) => {
      const i = prev.findIndex((x) => x.id === v.id);
      return i < 0 ? [v, ...prev] : prev.map((x) => (x.id === v.id ? v : x));
    });
  }, []);

  // TBM 장소는 설정의 공정명에서 고르므로 첫 공정을 미리 넣어 둔다(작업평가의 대분류와 같은 방식)
  const createTbm = React.useCallback(() => emptyTbm({ location: settings.processes[0] }), [settings.processes]);

  /** 새 교육일지 — 교육내용·실시자는 설정 기본값에서, 참석자 소속은 기본 소속에서 끌어온다 */
  const createEducation = React.useCallback(
    () =>
      emptyEducation({
        topics: settings.educationTopics,
        dept: settings.org.dept,
        ...settings.educationDefaults,
      }),
    [settings.educationTopics, settings.org.dept, settings.educationDefaults],
  );

  const removeRoutine = React.useCallback(async (id: string) => {
    await db.deleteRoutine(id);
    setRoutines((prev) => prev.filter((x) => x.id !== id));
  }, []);

  const signRoutine = React.useCallback(async (id: string, target: string, image: string | null) => {
    const next = await db.signRoutine(id, target, image);
    setRoutines((prev) => prev.map((x) => (x.id === next.id ? next : x)));
    return next;
  }, []);

  const saveCertReview = React.useCallback(async (v: CertReview) => {
    await db.putCertReview(v);
    setCertReviews((prev) => {
      const exists = prev.some((x) => x.id === v.id);
      return exists ? prev.map((x) => (x.id === v.id ? v : x)) : [...prev, v];
    });
  }, []);

  const removeCertReview = React.useCallback(async (id: string) => {
    await db.deleteCertReview(id);
    setCertReviews((prev) => prev.filter((x) => x.id !== id));
  }, []);

  /** 바뀐 항목만 저장한다. 화면에 먼저 반영하고(연달아 눌러도 앞의 것이 빠지지 않게) 실패하면 그 항목만 되돌린다 */
  const settingsNow = React.useRef(settings);
  settingsNow.current = settings;
  const settingsQueue = React.useRef<Promise<unknown>>(Promise.resolve());
  const updateSettings = React.useCallback(async (patch: Partial<AppSettings>) => {
    const before = settingsNow.current;
    const apply = (next: AppSettings) => {
      settingsNow.current = next;
      setRiskThreshold(next.risk.threshold);
      setSettings(next);
    };
    apply({ ...before, ...patch });
    const sent = settingsQueue.current.then(() => db.patchSettings(patch)); // 누른 순서대로 보낸다
    settingsQueue.current = sent.catch(() => undefined);
    try {
      await sent;
    } catch (e) {
      const now = settingsNow.current;
      const back = Object.fromEntries((Object.keys(patch) as (keyof AppSettings)[]).filter((k) => now[k] === patch[k]).map((k) => [k, before[k]]));
      apply({ ...now, ...back } as AppSettings);
      throw e;
    }
  }, []);

  const markBackedUp = React.useCallback(async () => {
    const t = Date.now();
    await db.setLastBackup(t);
    setLastBackup(t);
  }, []);

  const isAdmin = identity.role === "admin";
  const canEdit = isAdmin || settings.permissions.edit;
  const canDelete = isAdmin || settings.permissions.delete;
  const canUploadPhoto =
    isAdmin || settings.permissions.photo || settings.permissions.survey || settings.permissions.stopwork;
  const canSurvey = isAdmin || settings.permissions.survey;
  const canStopWork = isAdmin || settings.permissions.stopwork;
  const canJobAssessment = isAdmin || settings.permissions.jobAssessment;
  const canRoutine = isAdmin || settings.permissions.routine;
  const canEducationWrite = isAdmin || settings.permissions.education;

  const value = React.useMemo(
    () => ({
      loading,
      coreLoading,
      error,
      unauthorized,
      identity,
      canEdit,
      canDelete,
      canUploadPhoto,
      assessments,
      reload,
      createAssessment,
      saveAssessment,
      removeAssessment,
      updateRow,
      hazardInfos,
      createHazardInfo,
      saveHazardInfo,
      removeHazardInfo,
      inspections,
      createInspection,
      saveInspection,
      removeInspection,
      surveys,
      createSurvey,
      saveSurvey,
      removeSurvey,
      canSurvey,
      stopWorks,
      createStopWork,
      saveStopWork,
      removeStopWork,
      canStopWork,
      priorityActions,
      createPriorityAction,
      savePriorityAction,
      removePriorityAction,
      trainings,
      createTraining,
      saveTraining,
      removeTraining,
      signTraining,
      annualPlans,
      createAnnualPlan,
      saveAnnualPlan,
      removeAnnualPlan,
      jobAssessments,
      createJobAssessment,
      saveJobAssessment,
      removeJobAssessment,
      signJobAssessment,
      noSignJobAssessment,
      canJobAssessment,
      routines,
      createTbm,
      createEducation,
      saveRoutine,
      removeRoutine,
      signRoutine,
      canRoutine,
      canEducationWrite,
      certReviews,
      saveCertReview,
      removeCertReview,
      settings,
      updateSettings,
      lastBackup,
      markBackedUp,
    }),
    [
      loading,
      coreLoading,
      error,
      unauthorized,
      identity,
      canEdit,
      canDelete,
      canUploadPhoto,
      assessments,
      reload,
      createAssessment,
      saveAssessment,
      removeAssessment,
      updateRow,
      hazardInfos,
      createHazardInfo,
      saveHazardInfo,
      removeHazardInfo,
      inspections,
      createInspection,
      saveInspection,
      removeInspection,
      surveys,
      createSurvey,
      saveSurvey,
      removeSurvey,
      canSurvey,
      stopWorks,
      createStopWork,
      saveStopWork,
      removeStopWork,
      canStopWork,
      priorityActions,
      createPriorityAction,
      savePriorityAction,
      removePriorityAction,
      trainings,
      createTraining,
      saveTraining,
      removeTraining,
      signTraining,
      annualPlans,
      createAnnualPlan,
      saveAnnualPlan,
      removeAnnualPlan,
      jobAssessments,
      createJobAssessment,
      saveJobAssessment,
      removeJobAssessment,
      signJobAssessment,
      noSignJobAssessment,
      canJobAssessment,
      routines,
      createTbm,
      createEducation,
      saveRoutine,
      removeRoutine,
      signRoutine,
      canRoutine,
      canEducationWrite,
      certReviews,
      saveCertReview,
      removeCertReview,
      settings,
      updateSettings,
      lastBackup,
      markBackedUp,
    ],
  );

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const ctx = React.useContext(StoreContext);
  if (!ctx) throw new Error("StoreProvider 안에서만 사용할 수 있습니다");
  return ctx;
}

/** 전체 평가표를 가로질러 고위험군 행을 모은다 */
export type HighRiskEntry = { assessment: Assessment; row: RiskItem };
