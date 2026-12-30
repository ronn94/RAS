import { scrollPageTop } from "@/lib/utils";
import { CheckJobPage } from "@/pages/CheckJob";
import * as React from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui";
import { Shell, type ViewKey } from "@/components/shell";
import { RefreshButton } from "@/components/refresh";
import { AssessmentTabs } from "@/pages/AssessmentTabs";
import { HighRiskPage, type HighRiskFilter } from "@/pages/HighRisk";
import { HazardInfoPage } from "@/pages/HazardInfo";
import { InspectionsPage } from "@/pages/Inspections";
import { SurveysPage } from "@/pages/Surveys";
import { StopWorksPage } from "@/pages/StopWorks";
import { NearMissesPage } from "@/pages/NearMisses";
import { TrainingsPage } from "@/pages/Trainings";
import { AnnualPlanPage } from "@/pages/AnnualPlan";
import { CertReviewsPage } from "@/pages/CertReviews";
import { DashboardPage } from "@/pages/Dashboard";
import { SettingsPage } from "@/pages/Settings";
import { MySignsPage, useMySigns } from "@/pages/MySigns";
import { TodoPage } from "@/pages/Todo";
import { useTodo, type TodoDocs } from "@/lib/todo";
import { BackupPage } from "@/pages/Backup";
import { LoginPage } from "@/pages/Login";
import { checkAuth, logout as apiLogout, type Identity } from "@/lib/auth";
import { initMySign } from "@/lib/mySign";
import { FirstSign } from "@/components/firstSign";
import { useSession } from "@/components/sessionTimer";
import { ReportPage } from "@/pages/Report";
import { StoreProvider, useStore } from "@/store";
import { ViewJobPage } from "@/pages/ViewJob";

const TITLES: Record<ViewKey, string> = {
  mysigns: "내 서명함",
  todo: "처리할 일",
  dashboard: "대시보드",
  assessments: "위험성평가",
  highrisk: "고위험군",
  hazardinfo: "유해위험정보",
  inspections: "순회점검",
  surveys: "설문지",
  stopworks: "작업중지권",
  nearmiss: "아차사고/개선",
  annualplan: "연간계획",
  trainings: "실시서·공람표",
  certreviews: "정기·사후심사",
  settings: "설정",
  backup: "백업·복원",
  report: "제보·의견",
  menu: "전체 메뉴",
};

/** 관리자 전용 화면 — 게스트가 직접 상태를 조작해도 여기서 막는다 */
const ADMIN_ONLY_VIEWS = new Set<ViewKey>(["todo", "settings", "backup"]);
/** 이름 없이 들어온 접속(예전 게스트, 관리자)에는 내 서명함이 없다 — 관리자는 그 자리에 처리할 일을 둔다 */
const NO_NAME_VIEWS = new Set<ViewKey>(["mysigns"]);
const VIEW_KEYS = new Set<ViewKey>(Object.keys(TITLES) as ViewKey[]);

/**
 * 알림을 눌러 앱이 새로 열렸을 때 쓰는 진입점 — 서비스워커(public/sw.js)가
 * `/?view=stopworks&id=xxx` 형태로 열어 준다. 한 번 읽으면 주소창에서 지운다
 * (새로고침·뒤로가기 때 다시 그 화면으로 튀지 않게).
 */
function initialViewFromUrl(): { view: ViewKey; id: string | null } | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const v = params.get("view");
  if (!v || !VIEW_KEYS.has(v as ViewKey)) return null;
  return { view: v as ViewKey, id: params.get("id") };
}

function Router({ identity }: { identity: Identity }) {
  const { settings, error, unauthorized, reload, loading } = useStore();
  /** 설정 화면은 자료를 한 번이라도 다 받은 뒤에만 연다 — 받기 전 기본값을 저장해 기존 설정을 덮어쓰는 일이 없게 */
  const ready = React.useRef(false);
  if (!loading && !error) ready.current = true;
  const initialFromUrl = React.useMemo(initialViewFromUrl, []);
  /* 로그인하면 내 서명함부터(2026-12-30) — 관리자는 아래에서 처리할 일로, 이름 없는 게스트는 위험성평가로 바뀐다 */
  const [view, setView] = React.useState<ViewKey>(initialFromUrl?.view ?? "mysigns");
  const [openId, setOpenId] = React.useState<string | null>(initialFromUrl?.id ?? null);
  const isAdmin = identity.role === "admin";
  const session = useSession(identity.exp);
  const mySigns = useMySigns();
  React.useEffect(() => void initMySign(identity.name), [identity.name]);
  /** 다른 화면에서 넘어올 때 함께 건네는 것 — 펼칠 평가표 줄, 고위험군 조건, 새 문서 바로 쓰기 */
  const [hint, setHint] = React.useState<{ row?: string; filter?: HighRiskFilter; create?: ViewKey; docs?: TodoDocs["kind"]; /** 처리할 일에서 연 문서 — 닫으면 처리할 일로 돌아간다 */ todo?: boolean }>({});
  const go = (v: ViewKey, id: string | null = null, h: typeof hint = {}) => {
    setView(v);
    setOpenId(id);
    setHint(h);
    scrollPageTop();
  };

  React.useEffect(() => {
    if (initialFromUrl) window.history.replaceState(null, "", window.location.pathname);
  }, [initialFromUrl]);

  /** 앱이 이미 열려 있을 때 알림을 누르면 서비스워커가 새로고침 없이 이 메시지로 화면을 바꾼다 */
  React.useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data?.type !== "ras-navigate") return;
      const v = event.data.view as string | undefined;
      if (v && VIEW_KEYS.has(v as ViewKey)) {
        setView(v as ViewKey);
        setOpenId((event.data.id as string | undefined) ?? null);
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => navigator.serviceWorker?.removeEventListener("message", onMessage);
  }, []);

  const hidden = React.useMemo(() => new Set<ViewKey>([...(isAdmin ? [] : ADMIN_ONLY_VIEWS), ...(identity.name ? [] : NO_NAME_VIEWS)]), [isAdmin, identity.name]);
  const activeView = hidden.has(view) ? (isAdmin ? "todo" : "assessments") : view;
  const todo = useTodo(isAdmin, `${activeView}:${openId ?? ""}`);
  const openReport = (id: string | null) => (id === null && hint.todo ? go("todo") : setOpenId(id));

  const logout = async () => {
    await apiLogout();
    location.reload();
  };

  const displayName = identity.name || (identity.role === "guest" ? "게스트" : settings.profile.name || "관리자");
  const displayRole = identity.role === "guest" ? (identity.name ? "직원" : "보기 전용") : identity.name ? "관리자" : settings.profile.role;

  return (
    <Shell
      view={activeView}
      onSelect={(v) => {
        if (hidden.has(v)) return;
        go(v);
      }}
      title={TITLES[activeView]}
      /* 어느 메뉴에 있든 같은 자리에서 자료를 다시 받는다 */
      refresh={<RefreshButton />}
      session={session}
      user={{ name: displayName, role: displayRole, named: !!identity.name }}
      onLogout={() => void logout()}
      hiddenViews={hidden}
      signCount={mySigns.length}
      todoCount={todo.reports.length}
    >
      {activeView === "mysigns" && <MySignsPage onOpen={(x) => go(x.from === "training" ? "trainings" : "assessments", x.id)} />}
      {activeView === "todo" && <TodoPage todo={todo} onReport={(x) => go(x.view, x.id, { todo: true })} onDocs={(x) => go("assessments", null, { docs: x.kind })} />}
      {activeView === "dashboard" && (
        <DashboardPage onNavigate={(v, o) => go(v, o?.id ?? null, { row: o?.row, filter: o?.filter })} />
      )}
      {activeView === "report" && <ReportPage onOpen={(v, id) => go(v, id ?? null)} onNew={(v) => go(v, null, { create: v })} />}
      {activeView === "assessments" && <AssessmentTabs start={hint.docs} openId={openId} focusRow={hint.row} onOpen={(id) => { setHint({}); setOpenId(id); scrollPageTop(); }} />}
      {activeView === "highrisk" && <HighRiskPage initialFilter={hint.filter} />}
      {activeView === "hazardinfo" && <HazardInfoPage openId={openId} onOpen={setOpenId} />}
      {activeView === "inspections" && <InspectionsPage openId={openId} onOpen={setOpenId} />}
      {activeView === "surveys" && <SurveysPage startNew={hint.create === "surveys"} openId={openId} onOpen={openReport} />}
      {activeView === "stopworks" && <StopWorksPage startNew={hint.create === "stopworks"} openId={openId} onOpen={openReport} />}
      {activeView === "nearmiss" && <NearMissesPage startNew={hint.create === "nearmiss"} openId={openId} onOpen={openReport} />}
      {activeView === "annualplan" && <AnnualPlanPage />}
      {activeView === "trainings" && <TrainingsPage openId={openId} onOpen={setOpenId} />}
      {activeView === "certreviews" && <CertReviewsPage />}
      {isAdmin && activeView === "settings" && (ready.current ? <SettingsPage /> : <p className="p-6 text-center text-sm text-muted-foreground">불러오는 중…</p>)}
      {isAdmin && activeView === "backup" && <BackupPage />}

      {/* QR·알림으로 바로 연 문서가 먼저다 — 문서를 닫고 나왔을 때 묻는다 */}
      <FirstSign ready={!openId && !hint.create} />

      {(error || unauthorized) && (
        <div className="no-print fixed inset-x-0 bottom-[calc(68px+env(safe-area-inset-bottom))] z-50 md:bottom-4 mx-auto flex w-fit max-w-[calc(100%-2rem)] items-center gap-2 rounded-2xl bg-[#fbe3e3] px-4 py-2 text-sm text-[#a91f1f] shadow-lg ring-1 ring-destructive/20">
          <AlertTriangle className="size-3.5 shrink-0" />
          <span className="truncate">
            {unauthorized ? "로그인이 만료되었습니다." : error?.startsWith("고친 내용을") ? error : `서버에 연결하지 못했습니다: ${error}`}
          </span>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => (unauthorized ? location.reload() : void reload())}
          >
            {unauthorized ? "다시 로그인" : "다시 시도"}
          </Button>
        </div>
      )}
    </Shell>
  );
}

type AuthState = { status: "checking" } | { status: "out" } | { status: "in"; identity: Identity };

export default function App() {
  // BP 안전포털에서 여는 작업평가 보기·서명 화면 — 로그인 없이 보기 토큰으로 연다
  if (typeof window !== "undefined" && window.location.pathname === "/view/job") return <ViewJobPage />;
  if (typeof window !== "undefined" && window.location.pathname === "/c") return <CheckJobPage />;
  return <MainApp />;
}

function MainApp() {
  const [state, setState] = React.useState<AuthState>({ status: "checking" });

  React.useEffect(() => {
    let alive = true;
    void checkAuth().then((who) => {
      if (!alive) return;
      setState(who.authenticated ? { status: "in", identity: who } : { status: "out" });
    });
    return () => {
      alive = false;
    };
  }, []);

  if (state.status === "checking") {
    return (
      <div className="flex min-h-svh items-center justify-center">
        <p className="text-sm text-muted-foreground">확인 중…</p>
      </div>
    );
  }

  if (state.status === "out") {
    return (
      <LoginPage
        onSuccess={() => void checkAuth().then((who) => setState(who.authenticated ? { status: "in", identity: who } : { status: "out" }))}
      />
    );
  }

  return (
    <StoreProvider identity={state.identity}>
      <Router identity={state.identity} />
    </StoreProvider>
  );
}
