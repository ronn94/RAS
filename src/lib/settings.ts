/**
 * 앱 설정 — 유지보수를 코드 수정 없이 하기 위한 값들.
 * IndexedDB의 settings 스토어에 단일 레코드로 저장한다.
 */
import { DEFAULT_SIGN_ALERT, DEFAULT_SIGN_TEXT, cleanSignAlert, cleanSignText, type SignAlert, type SignAlertText } from "./signAlert";
import { DEFAULT_EDUCATION_TOPICS, DEFAULT_TBM_RISKS, type EducationTopic, type TbmRisk } from "./routine";
import { HAZARD_FACTORS, STATUSES, type HazardFactor } from "./types";

export type ScaleLabel = { value: number; label: string };

export type AppSettings = {
  /** 조직 · 기본값 */
  org: {
    orgName: string; // 기관명
    facility: string; // 기본 대상시설
    dept: string; // 기본 소속 — 순회점검 참석자 명단에 미리 채운다
    approver: { charge: string; review: string; approve: string }; // 결재자 기본값
  };
  /** 로컬 프로필 — 사이드바 표시·인쇄물 기본값에만 쓰인다 */
  profile: { name: string; role: string };
  /** 게스트 계정이 쓸 수 있는 기능. 관리 기능(설정 변경·백업·초기화)은 항상 막혀 있어 여기 없다 */
  permissions: {
    edit: boolean;
    delete: boolean;
    photo: boolean;
    survey: boolean;
    stopwork: boolean;
    /** 작업평가는 게스트가 직접 등록·수정·서명까지 다루는 문서라 전용 권한으로 뗀다 */
    jobAssessment: boolean;
    /** TBM은 작업 현장에서 게스트가 직접 등록·수정·서명까지 다루는 문서라 따로 뗀다 */
    routine: boolean;
    /** 일일교육은 등록·수정·삭제만 별도 — 기본은 관리자 전용이다(false). 서명은 위
     * routine 권한을 그대로 쓴다(참석자가 직접 서명하는 것까지 막을 이유는 없다) */
    education: boolean;
  };
  /**
   * 푸시 알림 종류별 on/off — 관리자 전용 기능이라 계정 하나에 공통으로 적용된다(기기별이 아니다).
   * 실제로 이 기기가 알림을 받을지는 별도로 이 기기에서 구독해야 한다(설정 → 알림).
   */
  notifications: {
    dueDate: boolean; // 개선기한 초과·임박 (매일 08:00, 해결될 때까지 반복)
    stopworkStale: boolean; // 작업중지 24시간 이상 미해제 (매일 08:00, 해결될 때까지 반복)
    newSurvey: boolean; // 설문지 제출 즉시
    newStopwork: boolean; // 작업중지·우선조치 신규 접수 즉시
  };
  /** 직원 서명 알림(src/lib/signAlert.ts) — 관리자 알림과 달리 직원이 받는다 */
  signAlert: SignAlert;
  signAlertText: SignAlertText;
  /** 목록 */
  processes: string[]; // 공정명
  /**
   * 유해위험요인 분류표 — 요인구분(=위험분류)과 그 아래 유해위험유형 코드.
   * 위험분류 목록의 정본이다(예전의 `hazardClasses: string[]`를 대체).
   */
  hazardFactors: HazardFactor[];
  statuses: string[];
  owners: string[]; // 담당자 후보
  /** 직원 명단 — 월간 게시용 보고서의 '열람 명단' 서명표에 쓴다(담당자 목록과 별개) */
  staff: string[];
  /**
   * 직원 명단 안에서 역할을 따로 지정한 사람들. 이름을 그대로 담으므로
   * 직원 명단에서 이름을 지우거나 고치면 여기서도 빠진다(이름이 곧 키다).
   * - supervisors: 관리감독자 — TBM 리더로 고를 수 있는 사람
   * - approvers: 승인자 — 작업평가의 승인자·인쇄물 결재란의 '승인'에 들어갈 사람
   */
  roles: { supervisors: string[]; approvers: string[] };
  /** 직원별 소속(이름 → 기계팀·전기팀·공정팀·실험실 등) — 참여자 명단에서 소속을 색 태그로 보여 준다 */
  staffTeams: Record<string, string>;
  /** 로그인 화면 공지사항(비우면 숨김) */
  loginNotice: string;
  /** 작업중지권 화면 전광판 문구(2026-12-04) — 줄마다 한 문장, 비우면 기본 문구 */
  stopWorkTicker: string;
  /** 전광판 켜기·끄기(2026-12-31) — 꺼도 적어 둔 문구는 남는다 */
  tickers: { stopWork: boolean; login: boolean };
  /**
   * 팀별로 되풀이하는 작업 이름 — TBM 등록 화면에서 토글 버튼으로 뜬다.
   * 키는 구분(기계팀·전기팀·공정팀·실험실)이고, 없는 팀은 빈 목록으로 본다.
   */
  workNames: Record<string, string[]>;
  /** 위험성 기준 */
  risk: {
    threshold: number; // 고위험군 기준점 (기본 8)
    likelihood: ScaleLabel[]; // 가능성 척도
    severity: ScaleLabel[]; // 중대성 척도
  };
  /** TBM 위험요인과 그에 딸린 안전대책 후보 — 설정에서 추가·삭제한다 */
  tbmRisks: TbmRisk[];
  /** 일일교육(안전보건교육일지)의 기본 교육내용 — 매일 같은 내용이라 여기 두고 등록 때 끌어온다 */
  educationTopics: EducationTopic[];
  /** 일일교육 실시자 기본값 — 늘 같은 사람이 같은 자리에서 하므로 등록 때 미리 채운다 */
  educationDefaults: { instructorRole: string; instructorName: string; place: string };
  updatedAt: number;
};

export const DEFAULT_SETTINGS: AppSettings = {
  org: {
    orgName: "",
    facility: "",
    dept: "용인사업소",
    approver: { charge: "", review: "", approve: "" },
  },
  profile: { name: "관리자", role: "안전관리자" },
  // 설문지·작업중지권·작업평가는 근로자에게 직접 받는 것이 목적이라 기본으로 켜 둔다
  // (작업중지권은 근로자의 법정 권리라 막아 두면 제도 자체가 굴러가지 않는다)
  permissions: {
    edit: false,
    delete: false,
    photo: false,
    survey: true,
    stopwork: true,
    jobAssessment: true,
    routine: true,
    // 일일교육은 관리자가 등록·관리하는 문서라 기본은 꺼 둔다(작업평가·TBM과 다르다)
    education: false,
  },
  // 전부 기본 켜짐 — 관리자가 필요 없는 종류만 끈다
  notifications: { dueDate: true, stopworkStale: true, newSurvey: true, newStopwork: true },
  signAlert: DEFAULT_SIGN_ALERT,
  signAlertText: DEFAULT_SIGN_TEXT,
  processes: [],
  hazardFactors: HAZARD_FACTORS.map((f) => ({ ...f, types: f.types.map((t) => ({ ...t })) })),
  statuses: [...STATUSES],
  owners: [],
  staff: [],
  roles: { supervisors: [], approvers: [] },
  staffTeams: {},
  loginNotice: "",
  stopWorkTicker: "",
  tickers: { stopWork: true, login: true },
  workNames: {},
  risk: {
    threshold: 8,
    likelihood: [
      { value: 1, label: "거의 없음" },
      { value: 2, label: "낮음" },
      { value: 3, label: "보통" },
      { value: 4, label: "높음" },
      { value: 5, label: "매우 높음" },
    ],
    severity: [
      { value: 1, label: "경미" },
      { value: 2, label: "경상" },
      { value: 3, label: "중상" },
      { value: 4, label: "사망" },
    ],
  },
  tbmRisks: DEFAULT_TBM_RISKS.map((r) => ({ ...r, measures: [...r.measures] })),
  educationTopics: DEFAULT_EDUCATION_TOPICS.map((t) => ({ ...t })),
  educationDefaults: { instructorRole: "운영팀장", instructorName: "김원동", place: "관리동 사무실" },
  updatedAt: 0,
};

/**
 * 예전 설정에는 위험분류가 이름만 담긴 배열(`hazardClasses`)이었다.
 * 그때 쓰던 이름 중 원본 분류표에 없는 것(화재·폭발, 밀폐공간 등)은
 * 코드가 없는 요인구분으로 살려 둔다 — 이미 그 값을 쓰는 행이 있을 수 있어서다.
 */
function migrateFactors(saved: Partial<AppSettings> & { hazardClasses?: string[] }): HazardFactor[] {
  // 예전 설정에는 유형에 '현재 조치사항' 후보(actions)가 없었다. 그때 저장된 유형은
  // actions가 통째로 undefined이므로, 같은 번호의 원본 후보 목록으로 한 번만 채워 준다
  // (관리자가 이미 손으로 비워 뒀다면 []이지 undefined가 아니므로 그대로 존중한다).
  const baseActions = new Map<string, string[]>();
  for (const f of DEFAULT_SETTINGS.hazardFactors) for (const t of f.types) baseActions.set(t.code, t.actions);

  if (saved.hazardFactors?.length) {
    return saved.hazardFactors.map((f) => ({
      ...f,
      types: (f.types ?? []).map((t) => ({ ...t, actions: t.actions ?? baseActions.get(t.code) ?? [] })),
    }));
  }
  const base = DEFAULT_SETTINGS.hazardFactors.map((f) => ({ ...f, types: f.types.map((t) => ({ ...t })) }));
  const known = new Set(base.map((f) => f.name));
  const extras = (saved.hazardClasses ?? []).filter((name) => name && !known.has(name));
  return [...base, ...extras.map((name, i) => ({ no: String(base.length + i + 1), name, types: [] }))];
}

/** 저장된 설정에 기본값을 채워 넣는다(항목이 추가돼도 안전하게 열리도록) */
export function withDefaults(saved: Partial<AppSettings> | undefined | null): AppSettings {
  if (!saved) return { ...DEFAULT_SETTINGS };
  return {
    org: { ...DEFAULT_SETTINGS.org, ...saved.org, approver: { ...DEFAULT_SETTINGS.org.approver, ...saved.org?.approver } },
    profile: { ...DEFAULT_SETTINGS.profile, ...saved.profile },
    permissions: { ...DEFAULT_SETTINGS.permissions, ...saved.permissions },
    notifications: { ...DEFAULT_SETTINGS.notifications, ...saved.notifications },
    signAlert: cleanSignAlert(saved.signAlert),
    signAlertText: cleanSignText(saved.signAlertText),
    processes: saved.processes ?? [],
    hazardFactors: migrateFactors(saved),
    statuses: saved.statuses?.length ? saved.statuses : DEFAULT_SETTINGS.statuses,
    owners: saved.owners ?? [],
    loginNotice: typeof saved.loginNotice === "string" ? saved.loginNotice : "",
    stopWorkTicker: typeof saved.stopWorkTicker === "string" ? saved.stopWorkTicker : "",
    tickers: { ...DEFAULT_SETTINGS.tickers, ...saved.tickers },
    staff: saved.staff ?? [],
    // 직원 명단에서 빠진 이름은 역할에서도 뺀다 — 명단이 정본이라 유령 이름이 남으면 안 된다
    staffTeams: Object.fromEntries(Object.entries(saved.staffTeams ?? {}).filter(([n, t]) => (saved.staff ?? []).includes(n) && typeof t === "string" && t)),
    roles: {
      supervisors: (saved.roles?.supervisors ?? []).filter((n) => (saved.staff ?? []).includes(n)),
      approvers: (saved.roles?.approvers ?? []).filter((n) => (saved.staff ?? []).includes(n)),
    },
    workNames: saved.workNames ?? {},
    risk: {
      threshold: saved.risk?.threshold ?? DEFAULT_SETTINGS.risk.threshold,
      likelihood: saved.risk?.likelihood?.length ? saved.risk.likelihood : DEFAULT_SETTINGS.risk.likelihood,
      severity: saved.risk?.severity?.length ? saved.risk.severity : DEFAULT_SETTINGS.risk.severity,
    },
    // 예전 설정에는 이 칸이 없다 — 그때 저장된 것은 원본 15종으로 채워 준다.
    // 관리자가 손으로 전부 지운 경우([])는 undefined가 아니므로 그대로 존중한다.
    tbmRisks: (saved.tbmRisks ?? DEFAULT_SETTINGS.tbmRisks).map((r) => ({ ...r, measures: [...(r.measures ?? [])] })),
    // ??는 undefined만 거른다 — 관리자가 일부러 비운 목록([])은 그대로 존중한다
    educationTopics: (saved.educationTopics ?? DEFAULT_SETTINGS.educationTopics).map((t) => ({
      text: t.text ?? "",
      note: t.note ?? "",
    })),
    educationDefaults: { ...DEFAULT_SETTINGS.educationDefaults, ...saved.educationDefaults },
    updatedAt: saved.updatedAt ?? 0,
  };
}

/**
 * 역할이 지정된 사람 목록 — 지정된 사람이 아직 없으면 **직원 명단 전체**를 돌려준다.
 * 아무도 지정하지 않은 상태에서 드롭다운이 텅 비면 아무것도 고를 수 없어, 지정하기
 * 전까지는 예전처럼 전원이 보이게 두는 것이다(지정하는 순간 그 사람들만 남는다).
 */
function roleList(settings: AppSettings, key: "supervisors" | "approvers"): string[] {
  const picked = settings.roles?.[key] ?? [];
  const names = picked.length > 0 ? picked : settings.staff;
  return [...names].sort((a, b) => a.localeCompare(b, "ko"));
}

/** 관리감독자 — TBM 리더 드롭다운이 쓴다 */
export const supervisorNames = (settings: AppSettings) => roleList(settings, "supervisors");

/** 승인자 — 작업평가의 승인자·인쇄물 결재란의 '승인'이 쓴다 */
export const approverNames = (settings: AppSettings) => roleList(settings, "approvers");

/** 그 팀에 등록된 반복 작업명 — TBM 등록 화면의 토글 버튼이 쓴다 */
export const workNamesOf = (settings: AppSettings, team: string) => settings.workNames?.[team] ?? [];

/** 위험분류 이름 목록 — 요인구분에서 뽑는다(화면 드롭다운·필터가 쓴다) */
export function classNames(settings: AppSettings): string[] {
  return settings.hazardFactors.map((f) => f.name);
}

/** 그 위험분류에 속한 유해위험유형 목록. 없는 분류면 빈 배열 */
export function typesOf(settings: AppSettings, className: string) {
  return settings.hazardFactors.find((f) => f.name === className)?.types ?? [];
}

/** 위험코드 번호 → "1.4 부딪힘". 못 찾으면 번호만 돌려준다 */
export function codeLabel(settings: AppSettings, code: string): string {
  if (!code) return "";
  for (const f of settings.hazardFactors) {
    const t = f.types.find((x) => x.code === code);
    if (t) return `${t.code} ${t.label}`;
  }
  return code;
}

/** 위험코드가 속한 위험분류 이름. 못 찾으면 빈 문자열 */
export function classOfCode(settings: AppSettings, code: string): string {
  if (!code) return "";
  return settings.hazardFactors.find((f) => f.types.some((t) => t.code === code))?.name ?? "";
}

/** 분류표의 모든 유해위험유형을 한 줄로 편다(순회점검처럼 분류 칸이 없는 서식용) */
export function allTypes(settings: AppSettings) {
  return settings.hazardFactors.flatMap((f) => f.types.map((t) => ({ ...t, className: f.name })));
}

/** 위험코드를 고르면 뜨는 '현재 조치사항' 후보(작업평가). 못 찾으면 빈 배열 */
export function actionsForCode(settings: AppSettings, code: string): string[] {
  if (!code) return [];
  for (const f of settings.hazardFactors) {
    const t = f.types.find((x) => x.code === code);
    if (t) return t.actions;
  }
  return [];
}

/**
 * 순회점검 항목이 아직 "이관됨"인지 — 그때 만든 평가표 행이 살아 있는지로 판단한다.
 * 상태를 따로 동기화하지 않으므로 평가표에서 행을 지우면 배지가 저절로 풀린다.
 *
 * 어느 평가표에 있는지는 보지 않고 **행 id만** 찾는다 — 평가표 상세에서 행을
 * 다른 평가표로 옮겨도 id는 그대로라, 옮겼다고 배지가 잘못 풀리면 안 되기 때문이다.
 */
export function inspectionMoved(
  assessments: { id: string; rows: { id: string }[] }[],
  movedTo?: { assessmentId: string; rowId?: string; at: number },
): boolean {
  if (!movedTo) return false;
  // rowId가 없는 옛 기록은 확인할 방법이 없으니 이관된 것으로 본다
  if (!movedTo.rowId) return assessments.some((a) => a.id === movedTo.assessmentId);
  return assessments.some((a) => a.rows.some((r) => r.id === movedTo.rowId));
}

/** 소속 색(작은 태그) — 정해진 4개 팀은 고정 색, 그 밖의 소속은 회색 */
export const TEAM_TONE: Record<string, string> = {
  기계팀: "bg-sky-100 text-sky-700 ring-sky-200",
  전기팀: "bg-amber-100 text-amber-800 ring-amber-200",
  공정팀: "bg-emerald-100 text-emerald-700 ring-emerald-200",
  실험실: "bg-violet-100 text-violet-700 ring-violet-200",
};
export const teamTone = (team: string) => TEAM_TONE[team] ?? "bg-muted text-muted-foreground ring-border";

/** 작업중지권 전광판 기본 문구 — 산업안전보건법 제51·52조 요지(줄마다 한 문장) */
export const DEFAULT_STOPWORK_TICKER = "산업안전보건법 제52조(근로자의 작업중지) ① 근로자는 산업재해가 발생할 급박한 위험이 있는 경우에는 작업을 중지하고 대피할 수 있습니다.\n② 작업을 중지하고 대피한 근로자는 지체 없이 그 사실을 관리감독자 등에게 보고해야 하며, 보고를 받은 사람은 안전 및 보건에 관한 조치를 해야 합니다.\n④ 사업주는 산업재해가 발생할 급박한 위험이 있다고 믿을 만한 합리적인 이유가 있을 때 작업을 중지하고 대피한 근로자에게 해고나 그 밖의 불리한 처우를 해서는 안 됩니다.\n제51조(사업주의 작업중지) 사업주는 산업재해가 발생할 급박한 위험이 있을 때에는 즉시 작업을 중지시키고 근로자를 작업장소에서 대피시키는 등 필요한 조치를 해야 합니다.\n위험하면 멈추세요 — 작업중지는 근로자의 권리입니다.";
