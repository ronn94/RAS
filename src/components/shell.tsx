/**
 * 화면 틀(2026-12-24 개편, 작업허가서와 같은 모양)
 * PC: 상단바(로고 | 위험성평가, 남은 시간, 새로고침, 계정) + 왼쪽 메뉴(접으면 아이콘만)
 * 휴대폰: 상단바(로고 | 화면 이름, 새로고침, ⋮) + 하단 메뉴 5개(대시보드·평가·제보·고위험군·전체)
 */
import * as React from "react";
import { createPortal } from "react-dom";
import {
  BadgeCheck, CalendarRange, ChevronDown, ChevronLeft, ClipboardCheck, ClipboardList, DatabaseBackup, EllipsisVertical,
  GraduationCap, ListChecks, LogOut, Menu, MessageSquareText, OctagonAlert, QrCode, Settings2, ShieldAlert, Siren, TriangleAlert, UserRound,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Dialog, DialogHeader, DialogTitle } from "@/components/ui";
import { MyInfoDialog } from "@/components/savedSign";
import { InstallAppButton } from "@/components/installApp";
import { SessionTimer, type Session } from "@/components/sessionTimer";
import { Brand } from "@/components/brand";
import { ShellContext, type DetailHead } from "@/components/pageHead";

/** 대시보드(타일) — 작업허가서 메뉴와 같은 그림. PC 메뉴와 휴대폰 하단 메뉴가 같이 쓴다 */
const DashIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><rect x="3" y="3" width="7.5" height="10" rx="1.6" /><rect x="14" y="3" width="7" height="5.5" rx="1.6" /><rect x="14" y="12" width="7" height="9" rx="1.6" /><rect x="3" y="16.5" width="7.5" height="4.5" rx="1.6" /></svg>
);

/** 서명함 — 작업허가서와 같은 그림 */
const TrayIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M8.4 5.5h7.2a1.7 1.7 0 0 1 1.3.6l3.6 4.4a1.7 1.7 0 0 1 .4 1.1v5.2a1.7 1.7 0 0 1-1.7 1.7H4.8a1.7 1.7 0 0 1-1.7-1.7v-5.2a1.7 1.7 0 0 1 .4-1.1l3.6-4.4a1.7 1.7 0 0 1 1.3-.6z" /><path d="M3.2 11.6h4.7c.5 0 .8.3.9.8a3.25 3.25 0 0 0 6.4 0c.1-.5.4-.8.9-.8h4.7" /></svg>
);

/** 처리할 일(관리자) — 작업허가서와 같은 그림 */
const TodoIcon = () => (
  <svg viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M20.5 11.5V19a1.8 1.8 0 0 1-1.8 1.8H5A1.8 1.8 0 0 1 3.2 19V5.3A1.8 1.8 0 0 1 5 3.5h10.5" /><path d="m8.5 11.3 3.2 3.2L21 5" /></svg>
);

export type ViewKey =
  | "mysigns"
  | "todo"
  | "dashboard"
  | "assessments"
  | "highrisk"
  | "hazardinfo"
  | "inspections"
  | "surveys"
  | "stopworks"
  | "nearmiss"
  | "annualplan"
  | "trainings"
  | "certreviews"
  | "settings"
  | "backup"
  /** 휴대폰 하단 메뉴 전용 화면 */
  | "report"
  | "menu";

type NavItem = { key: ViewKey; title: string; icon: React.ReactNode };

const NAV_GROUPS: { label: string; items: NavItem[] }[] = [
  {
    // 작업허가서 메뉴와 같은 묶음(2026-12-30)
    label: "현황",
    items: [
      { key: "mysigns", title: "내 서명함", icon: <TrayIcon /> },
      { key: "todo", title: "처리할 일", icon: <TodoIcon /> },
      { key: "dashboard", title: "대시보드", icon: <DashIcon /> },
    ],
  },
  {
    label: "평가",
    items: [
      { key: "assessments", title: "위험성평가", icon: <ListChecks /> },
      { key: "highrisk", title: "고위험군", icon: <ShieldAlert /> },
      { key: "hazardinfo", title: "유해위험정보", icon: <ClipboardList /> },
      { key: "inspections", title: "순회점검", icon: <ClipboardCheck /> },
    ],
  },
  {
    // 근로자가 직접 쓰는 서식 셋 — 의견(설문지)·아차사고·작업중지
    label: "제보·의견",
    items: [
      { key: "surveys", title: "설문지", icon: <MessageSquareText /> },
      { key: "nearmiss", title: "아차사고/개선", icon: <TriangleAlert /> },
      { key: "stopworks", title: "작업중지권", icon: <OctagonAlert /> },
    ],
  },
  {
    label: "이력",
    items: [
      { key: "annualplan", title: "연간계획", icon: <CalendarRange /> },
      { key: "trainings", title: "실시서·공람표", icon: <GraduationCap /> },
      { key: "certreviews", title: "정기·사후심사", icon: <BadgeCheck /> },
    ],
  },
];

const NAV_SECONDARY: NavItem[] = [
  { key: "settings", title: "설정", icon: <Settings2 /> },
  { key: "backup", title: "백업·복원", icon: <DatabaseBackup /> },
];

type User = { name: string; role: string; /** 이름으로 로그인했는가 — 내 정보(저장 서명)를 연다 */ named?: boolean };
const ROW = "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-muted [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-muted-foreground";

/** 왼쪽 메뉴 아래 '휴대폰으로 접속'(PC, 2026-12-28, 작업허가서와 같은 모양) — 누르면 버튼 옆에 큰 QR코드와 사용 순서가 열린다. 바깥을 누르거나 Esc면 닫힌다 */
function SideQr({ open }: { open: boolean }) {
  const btn = React.useRef<HTMLButtonElement>(null);
  const pop = React.useRef<HTMLDivElement>(null);
  const [at, setAt] = React.useState<{ left: number; bottom: number } | null>(null);
  const shown = !!at;
  React.useEffect(() => setAt(null), [open]);
  React.useEffect(() => {
    if (!shown) return;
    const close = () => setAt(null);
    const out = (e: PointerEvent) => {
      const t = e.target as Node;
      if (!pop.current?.contains(t) && !btn.current?.contains(t)) close();
    };
    const key = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      close();
      btn.current?.focus();
    };
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", key);
    window.addEventListener("resize", close);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", key);
      window.removeEventListener("resize", close);
    };
  }, [shown]);
  const toggle = () => {
    if (at || !btn.current) return setAt(null);
    const r = btn.current.getBoundingClientRect();
    setAt({ left: r.right + 14, bottom: Math.max(12, window.innerHeight - r.bottom) });
  };
  return (
    <>
      <button
        ref={btn}
        type="button"
        onClick={toggle}
        aria-haspopup="dialog"
        aria-expanded={shown}
        aria-label="휴대폰으로 접속"
        title={open ? undefined : "휴대폰으로 접속"}
        className={cn(
          "my-1.5 flex h-10 w-full shrink-0 items-center gap-3 rounded-[10px] text-left text-[15px] font-bold whitespace-nowrap text-accent-foreground transition-colors outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/30 [&_svg]:size-[19px] [&_svg]:shrink-0 [@media(max-height:900px)]:h-9 [@media(max-height:790px)]:h-8! [@media(min-height:960px)]:h-11",
          open ? "px-3" : "justify-center",
          shown ? "bg-accent" : "bg-[#F0F5F4]",
        )}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V5a1 1 0 0 1 1-1h4M15 4h4a1 1 0 0 1 1 1v4M20 15v4a1 1 0 0 1-1 1h-4M9 20H5a1 1 0 0 1-1-1v-4" /><path d="M8.5 12h7" /></svg>
        {open && "휴대폰으로 접속"}
      </button>
      {at && createPortal(
        <div ref={pop} role="dialog" aria-label="휴대폰으로 접속" style={at} className="no-print fixed z-50 w-60 rounded-2xl border bg-background p-[18px] text-center text-foreground shadow-[0_12px_32px_rgba(30,39,45,.16)]">
          <b className="text-base font-extrabold">휴대폰으로 접속</b>
          <img src="/ras-qr.svg" alt="RAS 접속 QR코드" className="mx-auto my-3.5 size-[170px]" />
          <ol className="grid gap-2 border-t pt-3.5 text-left text-sm">
            {["휴대폰 카메라를 켭니다", "QR코드를 비춥니다", "화면에 뜬 주소를 누릅니다"].map((t, i) => (
              <li key={t} className="flex items-center gap-2 whitespace-nowrap">
                <span aria-hidden="true" className="size-5 shrink-0 rounded-full bg-accent text-center text-xs leading-5 font-bold text-accent-foreground">{i + 1}</span>{t}
              </li>
            ))}
          </ol>
        </div>,
        document.body,
      )}
    </>
  );
}

/** 서명할 문서 수 */
const Count = ({ n, className }: { n: number; className?: string }) => (n > 0 ? <b className={cn("min-w-[18px] rounded-full bg-[#D92D2D] px-1 text-center text-[11px] leading-[18px] font-bold text-white", className)}>{n > 99 ? "99+" : n}</b> : null);

function SideNav({ groups, counts, view, onSelect, open, onToggle, secondary }: { groups: typeof NAV_GROUPS; counts: Partial<Record<ViewKey, number>>; view: ViewKey; onSelect: (v: ViewKey) => void; open: boolean; onToggle: () => void; secondary: NavItem[] }) {
  const item = (x: NavItem) => (
    <button
      key={x.key}
      type="button"
      onClick={() => onSelect(x.key)}
      aria-current={view === x.key ? "page" : undefined}
      aria-label={x.title}
      title={open ? undefined : x.title}
      className={cn(
        "relative flex h-10 w-full shrink-0 items-center gap-3 rounded-[10px] text-left text-[15px] whitespace-nowrap transition-colors outline-none [@media(min-height:960px)]:h-11 focus-visible:ring-3 focus-visible:ring-ring/30 [&_svg]:size-[19px] [&_svg]:shrink-0 [@media(max-height:900px)]:h-9 [@media(max-height:790px)]:h-8!",
        open ? "px-3" : "justify-center",
        view === x.key ? "bg-accent font-bold text-accent-foreground" : "font-medium hover:bg-muted",
      )}
    >
      {x.icon}
      {open && x.title}
      <Count n={counts[x.key] ?? 0} className={open ? "ml-auto" : "absolute top-0.5 right-0.5"} />
    </button>
  );
  return (
    <nav
      aria-label="주 메뉴"
      className={cn(
        "no-print sticky top-14 hidden h-[calc(100svh-56px)] shrink-0 flex-col border-r bg-background p-2 transition-[width] duration-200 md:flex",
        open ? "w-52" : "w-[60px]",
      )}
    >
      {/* 접기 버튼 — 상단바가 아니라 메뉴 맨 위(work-permit과 같은 짜임). 폭 43px이면 접든 펴든 아래 아이콘들과 세로로 맞는다 */}
      <button type="button" onClick={onToggle} aria-label={open ? "메뉴 접기" : "메뉴 펼치기"} aria-expanded={open} className="grid h-10 w-[43px] shrink-0 place-content-center rounded-[10px] outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30 [@media(max-height:900px)]:h-9 [@media(max-height:790px)]:h-8! [&_svg]:size-5">
        <Menu />
      </button>
      <div className="scroll-slim flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto">
        {groups.map((g, i) => (
          <React.Fragment key={g.label}>
            {i > 0 && <hr className={cn("mx-2 shrink-0", open ? "mt-2 [@media(max-height:900px)]:mt-1" : "my-2")} />}
            {open && <div className="px-3 pt-2.5 pb-1 text-xs font-bold text-muted-foreground [@media(max-height:900px)]:pt-1.5 [@media(max-height:790px)]:pt-1! [@media(max-height:790px)]:pb-0.5!">{g.label}</div>}
            {g.items.map(item)}
          </React.Fragment>
        ))}
      </div>
      <SideQr open={open} />
      {secondary.length > 0 && <div className="border-t pt-1.5">{secondary.map(item)}</div>}
    </nav>
  );
}

/** 누르면 펼쳐지는 작은 메뉴 — 바깥을 누르거나 Esc면 닫힌다 */
/** 상단바 메뉴의 플랫폼 이동(2027-01-01, 시안 1안) — BP·RAS·PTW 세 앱이 같은 모양·같은 자리.
 *  쓰던 내용이 사라지지 않게 새 창으로 연다. 아이콘은 설치 아이콘과 같은 그림(public/apps) */
const APPS = [
  { key: "bp", label: "BP", url: "https://safety-docs.hubfib.workers.dev" },
  { key: "ras", label: "RAS", url: "https://ras.hubfib.workers.dev" },
  { key: "ptw", label: "PTW", url: "https://work-permit.hubfib.workers.dev" },
];
const APP = "grid justify-items-center gap-1.5 rounded-xl pt-2.5 pb-2 text-[13px] leading-4 font-semibold tracking-tight whitespace-nowrap [&>img]:size-10 [&>img]:rounded-[11px]";
function AppSwitch({ onGo, className }: { onGo: () => void; className?: string }) {
  return (
    <nav aria-label="플랫폼 이동" className={cn("mb-1.5 grid grid-cols-3 gap-0.5 border-b px-0.5 pt-0.5 pb-2", className)}>
      {APPS.map((a) => a.key === "ras"
        ? <span key={a.key} aria-current="page" className={cn(APP, "bg-accent font-bold text-accent-foreground")}><img src={`/apps/${a.key}.png`} alt="" />{a.label}</span>
        : <a key={a.key} href={a.url} target="_blank" rel="noopener" onClick={onGo} className={cn(APP, "hover:bg-muted")}><img src={`/apps/${a.key}.png`} alt="" />{a.label}</a>)}
    </nav>
  );
}

export function Popup({ label, trigger, className, triggerClassName, children }: { label: string; trigger: React.ReactNode; className?: string; triggerClassName?: string; children: (close: () => void) => React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const ref = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!open) return;
    const out = (e: PointerEvent) => !ref.current?.contains(e.target as Node) && setOpen(false);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("pointerdown", out);
    document.addEventListener("keydown", key);
    return () => {
      document.removeEventListener("pointerdown", out);
      document.removeEventListener("keydown", key);
    };
  }, [open]);
  return (
    <div ref={ref} className="relative">
      <button type="button" aria-label={label} aria-expanded={open} onClick={() => setOpen((v) => !v)} className={triggerClassName}>
        {trigger}
      </button>
      {open && <div className={cn("absolute top-full right-0 z-40 mt-1 w-60 rounded-2xl border bg-popover p-1.5 shadow-xl", className)}>{children(() => setOpen(false))}</div>}
    </div>
  );
}

const ICON_BTN = "grid size-11 place-content-center rounded-[10px] hover:bg-muted md:size-10 [&_svg]:size-5";

export function Shell({
  view,
  onSelect,
  title,
  refresh,
  session,
  user,
  onLogout,
  hiddenViews,
  signCount = 0,
  todoCount = 0,
  children,
}: {
  view: ViewKey;
  onSelect: (v: ViewKey) => void;
  title: string;
  refresh?: React.ReactNode;
  session: Session;
  user: User;
  onLogout: () => void;
  hiddenViews?: Set<ViewKey>;
  /** 내 서명함에 남은 문서 수 */
  signCount?: number;
  /** 관리자가 처리할 새 제보 수 */
  todoCount?: number;
  children: React.ReactNode;
}) {
  const [navOpen, setNavOpen] = React.useState(() => localStorage.getItem("ras.sidebarOpen") !== "0");
  const [detail, setDetail] = React.useState<DetailHead | null>(null);
  const [qr, setQr] = React.useState(false);
  const [info, setInfo] = React.useState(false);
  /** 화면이 바뀌면 본문에 초점을 둔다 — 스크롤되는 칸이라야 키보드(스페이스 · PageDown)가 바로 듣는다 */
  const main = React.useRef<HTMLElement>(null);
  React.useEffect(() => {
    const el = main.current;
    if (el && !el.contains(document.activeElement) && window.matchMedia("(min-width: 768px)").matches) el.focus({ preventScroll: true });
  }, [view]);
  const secondary = NAV_SECONDARY.filter((x) => !hiddenViews?.has(x.key));
  const groups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((x) => !hiddenViews?.has(x.key)) }));
  /** 휴대폰 하단 가운데 — 직원은 내 서명함, 관리자는 처리할 일, 이름 없는 게스트는 고위험군 */
  const mid: ViewKey = !hiddenViews?.has("mysigns") ? "mysigns" : !hiddenViews.has("todo") ? "todo" : "highrisk";
  const [headSlot, setHeadSlot] = React.useState<HTMLElement | null>(null);
  const ctx = React.useMemo(() => ({ title, setDetail, headSlot }), [title, headSlot]);
  const toggleNav = () => {
    localStorage.setItem("ras.sidebarOpen", navOpen ? "0" : "1");
    setNavOpen(!navOpen);
  };

  const accountRows = (close: () => void) => (
    <>
      {user.named && <button type="button" className={ROW} onClick={() => { close(); setInfo(true); }}><UserRound />내 정보</button>}
      {secondary.map((x) => (
        <button key={x.key} type="button" className={ROW} onClick={() => { close(); onSelect(x.key); }}>
          {x.icon}
          {x.title}
        </button>
      ))}
      <InstallAppButton className={ROW} />
      <button type="button" className={ROW} onClick={onLogout}>
        <LogOut />로그아웃
      </button>
    </>
  );

  const tab = (key: ViewKey, label: string, icon: React.ReactNode, on: boolean) => (
    <button key={key} type="button" onClick={() => onSelect(key)} aria-current={on ? "page" : undefined}
      className={cn("flex h-12 flex-1 flex-col items-center justify-center gap-0.5 rounded-xl text-[12px] [&_svg]:size-[22px]", key === "report" ? "font-bold text-destructive" : on ? "font-bold text-accent-foreground" : key === "mysigns" || key === "todo" ? "font-bold" : "font-medium text-muted-foreground")}>
      {icon}
      <span className="leading-4">{label}</span>
    </button>
  );
  /** 휴대폰 화면 이름 — 하단 메뉴에 이름이 있는 화면은 되풀이하지 않는다 */
  const phoneTitle = detail ? detail.title : ["dashboard", "assessments", "report", "menu", mid].includes(view) ? "" : title;
  const inReport = view === "report" || view === "surveys" || view === "nearmiss" || view === "stopworks";

  return (
    <ShellContext.Provider value={ctx}>
      <div className="min-h-svh">
        <header className="no-print sticky top-0 z-30 flex h-14 items-center border-b bg-background pr-1.5 pl-4 md:pr-3 [&>:nth-last-child(-n+3)]:ml-1 md:[&>:nth-last-child(-n+3)]:ml-2">
          {detail?.onBack ? (
            <button type="button" className={cn(ICON_BTN, "-ml-3 shrink-0 md:hidden")} onClick={detail.onBack} aria-label="뒤로">
              <ChevronLeft className="size-6!" />
            </button>
          ) : null}
          {/* 어느 화면에서나 같은 로고(로그인 화면과 같은 짜임). 화면 이름은 본문 맨 위에 있다 */}
          <div className="min-w-0 flex-1"><Brand tight={!!detail?.onBack} /></div>
          <SessionTimer session={session} className="h-10 gap-[7px] overflow-hidden rounded-[10px] border border-field pl-3 font-bold text-foreground max-md:hidden [&>button]:ml-1.5 [&>button]:rounded-none [&>button]:border-l [&>button]:px-3.5" />
          <span className="md:[&>button]:rounded-[10px] md:[&>button]:border-field">{refresh}</span>
          <Popup
            label="계정 메뉴"
            triggerClassName="hidden h-10 items-center gap-2 rounded-[10px] border border-field px-3 text-sm font-bold hover:bg-muted md:flex"
            trigger={<><UserRound className="size-5" />{user.name}{user.role !== user.name && <span className="rounded-md bg-accent px-[7px] py-0.5 text-xs text-accent-foreground">{user.role}</span>}<ChevronDown className="size-4" /></>}
          >
            {(close) => <><AppSwitch onGo={close} />{accountRows(close)}</>}
          </Popup>
          <div className="md:hidden">
            <Popup label="더보기" triggerClassName={ICON_BTN} trigger={<EllipsisVertical />}>
              {(close) => (
                <>
                  <div className="px-3 pt-2 pb-1 text-sm text-muted-foreground"><b className="text-foreground">{user.name}</b>{user.role !== user.name && ` · ${user.role}`}</div>
                  <SessionTimer session={session} className="h-11 w-full px-3 text-[15px] [&>button]:ml-auto" />
                  <AppSwitch onGo={close} className="mt-1.5 border-t pt-2" />
                  {accountRows(close)}
                </>
              )}
            </Popup>
          </div>
        </header>

        <div className="flex">
          <SideNav groups={groups} counts={{ mysigns: signCount, todo: todoCount }} view={view} onSelect={onSelect} open={navOpen} onToggle={toggleNav} secondary={secondary} />
          <main ref={main} tabIndex={-1} data-slot="app-main" className="@container/main min-w-0 flex-1 outline-none">
            <div data-slot="app-content" data-doc={detail ? "" : undefined} className={cn("flex flex-col gap-4 px-4 pt-4 md:px-6 md:py-5", detail ? "max-md:pb-[calc(84px+env(safe-area-inset-bottom))]" : "max-md:pb-[calc(76px+env(safe-area-inset-bottom))]")}>
              {phoneTitle && (
                <div className="no-print -mb-1 flex items-center gap-2 md:hidden">
                  <h1 className="min-w-0 flex-1 text-xl leading-7 font-extrabold break-keep">{phoneTitle}</h1>
                  <div ref={setHeadSlot} className="flex shrink-0 gap-2" />
                </div>
              )}
              {view === "menu" ? (
                <MenuPage groups={groups} user={user} session={session} onSelect={onSelect} onQr={() => setQr(true)} rows={accountRows(() => undefined)} />
              ) : (
                children
              )}
            </div>
          </main>
        </div>

        {!detail && (
          <nav aria-label="주 메뉴" className="no-print fixed inset-x-0 bottom-0 z-30 flex items-center border-t bg-background px-2 pt-0.5 pb-[calc(2px+max(0px,env(safe-area-inset-bottom)-12px))] md:hidden">
            {/* 작업허가서와 같은 자리(2026-12-30, 시안 2안) — 가운데 내 서명함, 그 옆 대시보드. 제보는 빨간색으로 눈에 띄게 */}
            {tab("assessments", "평가", <ListChecks />, view === "assessments")}
            {tab("report", "제보", <span className={cn("-my-[3px] flex h-7 w-11 items-center justify-center rounded-[10px]", inReport && "bg-destructive/12")}><Siren /></span>, inReport)}
            {mid !== "highrisk" ? tab(mid, mid === "todo" ? "처리할 일" : "내 서명함", <span className="relative -my-[3px] flex h-7 w-11 items-center justify-center">{mid === "todo" ? <TodoIcon /> : <TrayIcon />}<Count n={mid === "todo" ? todoCount : signCount} className="absolute -top-0.5 left-[25px]" /></span>, view === mid) : tab("highrisk", "고위험군", <ShieldAlert />, view === "highrisk")}
            {tab("dashboard", "대시보드", <DashIcon />, view === "dashboard")}
            {tab("menu", "전체", <Menu />, !inReport && !["dashboard", "assessments", mid].includes(view))}
          </nav>
        )}

        {info && <MyInfoDialog role={user.role} onClose={() => setInfo(false)} />}
        <Dialog open={qr} onClose={() => setQr(false)}>
          <DialogHeader><DialogTitle>RAS 접속 QR코드</DialogTitle></DialogHeader>
          <img src="/ras-qr.svg" alt="RAS 접속 QR코드" className="mx-auto w-56" />
        </Dialog>
      </div>
    </ShellContext.Provider>
  );
}

/** 휴대폰 '전체' — 모든 메뉴를 한 화면에 */
function MenuPage({ groups, user, session, onSelect, onQr, rows }: { groups: typeof NAV_GROUPS; user: User; session: Session; onSelect: (v: ViewKey) => void; onQr: () => void; rows: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-xl space-y-3">
      <div className="flex items-center gap-3 rounded-2xl bg-card px-4 py-2.5 border">
        <span className="grid size-10 shrink-0 place-content-center rounded-full bg-accent text-accent-foreground"><UserRound className="size-5" /></span>
        <span className="min-w-0 flex-1"><b className="block truncate">{user.name}</b>{user.role !== user.name && <span className="text-xs text-muted-foreground">{user.role}</span>}</span>
        <SessionTimer session={session} />
      </div>
      {groups.map((g) => (
        <section key={g.label} className="space-y-1.5">
          <h2 className="text-sm font-bold text-muted-foreground">{g.label}</h2>
          <div className="grid grid-cols-2 gap-2">
            {g.items.map((x) => (
              <button key={x.key} type="button" onClick={() => onSelect(x.key)} className="flex h-12 items-center gap-2.5 rounded-xl bg-card px-3.5 text-left text-[15px] font-bold whitespace-nowrap border active:bg-muted max-[359px]:px-2.5 max-[359px]:text-sm [&_svg]:size-5 [&_svg]:shrink-0 [&_svg]:text-accent-foreground">
                {x.icon}
                {x.title}
              </button>
            ))}
          </div>
        </section>
      ))}
      <div className="rounded-2xl bg-card p-1 border">
        <button type="button" className={ROW} onClick={onQr}><QrCode />접속 QR코드</button>
        {rows}
      </div>
    </div>
  );
}
