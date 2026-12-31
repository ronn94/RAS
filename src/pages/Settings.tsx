/**
 * 설정(2026-12-30 정리) — 한 화면에 다 쌓지 않고 8개 묶음으로 나눈다.
 * PC는 왼쪽 목차, 태블릿은 위쪽 버튼 줄, 휴대폰은 목록에서 하나를 골라 들어간다.
 * 저장은 두 가지다 — 누르면 끝나는 것(체크·목록·명단)은 바로 저장하고 '되돌리기'를 띄우고,
 * 글자를 치는 칸은 화면 아래 저장 줄에서 한꺼번에 저장한다(한 자마다 저장하면 타이핑이 끊긴다).
 */
import * as React from "react";
import { ChevronRight } from "lucide-react";
import { PageHead, useDetailHead, useMedia } from "@/components/pageHead";
import {
  EducationTopicEditor, FactorEditor, ListEditor, PushDeviceToggle, ScaleEditor, StaffEditor, StaffLoginCard, SurveyBackfillCard, TbmRiskEditor, ThresholdInput,
} from "@/components/settingsEditors";
import { StaffPhone } from "@/components/staffPhone";
import { SignAlertEditor } from "@/components/signAlert";
import { DEFAULT_SIGN_TEXT, cleanSignText } from "@/lib/signAlert";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Input, Label, Textarea } from "@/components/ui";
import { JOB_TEAMS } from "@/lib/jobAssessment";
import { DEFAULT_SETTINGS, DEFAULT_STOPWORK_TICKER, type AppSettings } from "@/lib/settings";
import { STATUSES } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useStore } from "@/store";

/** 저장을 눌러야 반영되는 항목 */
const TYPED = {
  profile: "관리자 이름", loginNotice: "로그인 공지", stopWorkTicker: "전광판 문구", org: "기본값", risk: "위험성 기준",
  hazardFactors: "유해위험요인 분류표", tbmRisks: "TBM 위험요인", educationTopics: "일일교육 내용", educationDefaults: "일일교육 실시자", signAlertText: "서명 알림 문구",
} as const;
type TypedKey = keyof typeof TYPED;
type Edits = Partial<Pick<AppSettings, TypedKey>>;
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const SECTIONS = [
  { key: "login", label: "로그인·계정", edits: ["profile"] },
  { key: "notice", label: "공지·전광판", edits: ["loginNotice", "stopWorkTicker"] },
  { key: "staff", label: "직원 명단", edits: [] },
  { key: "perm", label: "직원 권한", edits: [] },
  { key: "push", label: "알림", edits: ["signAlertText"] },
  { key: "lists", label: "기본값·목록", edits: ["org"] },
  { key: "risk", label: "위험성 기준", edits: ["risk", "hazardFactors"] },
  { key: "routine", label: "TBM·일일교육", edits: ["tbmRisks", "educationTopics", "educationDefaults"] },
] as const satisfies readonly { key: string; label: string; edits: readonly TypedKey[] }[];
type SectionId = (typeof SECTIONS)[number]["key"];

/** 다른 메뉴에 다녀와도 저장하지 않은 글과 보던 묶음을 그대로 둔다 */
let keptEdits: Edits = {};
let keptSection: SectionId = "login";
if (typeof window !== "undefined") window.addEventListener("beforeunload", (e) => { if (Object.keys(keptEdits).length) e.preventDefault(); });

/** 저장하기 전에 아무것도 적지 않은 빈 줄을 뺀다 */
function tidy(e: Edits): Edits {
  const v = { ...e };
  if (v.educationTopics) v.educationTopics = v.educationTopics.filter((t) => t.text.trim() || t.note.trim());
  if (v.tbmRisks) v.tbmRisks = v.tbmRisks.filter((r) => r.label.trim() || r.measures.length);
  if (v.hazardFactors) v.hazardFactors = v.hazardFactors.map((f) => ({ ...f, types: f.types.filter((t) => t.label.trim() || t.actions.length) })).filter((f) => f.name.trim() || f.types.length);
  if (v.signAlertText) v.signAlertText = cleanSignText(v.signAlertText);
  return v;
}

function Box({ title, desc, action, children }: { title: string; desc?: React.ReactNode; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <Card>
      <CardHeader className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle>{title}</CardTitle>
          {desc && <CardDescription className="break-keep">{desc}</CardDescription>}
        </div>
        {action}
      </CardHeader>
      <CardContent>{children}</CardContent>
    </Card>
  );
}

function Field({ label, value, onChange, placeholder }: { label: string; value: string; onChange: (v: string) => void; placeholder?: string }) {
  const id = React.useId();
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="block">{label}</Label>
      <Input id={id} value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} />
    </div>
  );
}

function Checks<K extends string>({ items, value, onChange }: { items: readonly { key: K; label: string; hint: string }[]; value: Record<K, boolean>; onChange: (v: Record<K, boolean>) => void }) {
  return (
    <div className="grid gap-2 xl:grid-cols-2">
      {items.map((p) => (
        <label key={p.key} className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-muted/40 px-3.5 py-2">
          <Checkbox checked={value[p.key]} onChange={(e) => onChange({ ...value, [p.key]: e.target.checked })} />
          <span className="min-w-0"><b className="block text-[15px]">{p.label}</b><span className="block text-[13px] break-keep text-muted-foreground">{p.hint}</span></span>
        </label>
      ))}
    </div>
  );
}

const TICKERS = [
  { key: "stopWork", label: "작업중지권 전광판", hint: "작업중지권 화면 맨 위" },
  { key: "login", label: "로그인 공지 전광판", hint: "로그인 화면의 로고 아래" },
] as const;
const PERMS = [
  { key: "edit", label: "평가표 편집", hint: "평가표 항목 추가·수정" },
  { key: "delete", label: "삭제", hint: "평가표·행·유해위험정보 삭제" },
  { key: "photo", label: "사진 첨부", hint: "개선 전·후 사진 올리기·삭제" },
  { key: "survey", label: "설문지", hint: "설문지 작성·수정·삭제" },
  { key: "stopwork", label: "작업중지 요청", hint: "작성·수정. 근로자의 법정 권리라 켜 두는 것이 좋습니다" },
  { key: "jobAssessment", label: "작업평가", hint: "등록·수정·참여자 서명" },
  { key: "routine", label: "TBM", hint: "등록·수정·삭제, 일일교육 참석자 서명 포함" },
  { key: "education", label: "일일교육", hint: "등록·수정·삭제" },
] as const;
const ALERTS = [
  { key: "dueDate", label: "개선기한 초과·임박", hint: "매일 오전 8시, 해결될 때까지" },
  { key: "stopworkStale", label: "작업중지 장기 미해제", hint: "24시간이 지나면 매일 오전 8시" },
  { key: "newSurvey", label: "설문지 제출", hint: "등록되는 즉시" },
  { key: "newStopwork", label: "작업중지·우선조치 접수", hint: "등록되는 즉시" },
] as const;

export function SettingsPage() {
  const { settings, updateSettings } = useStore();
  const wide = useMedia("(min-width: 768px)");
  const [picked, setPicked] = React.useState<SectionId | null>(null);
  const section = picked ?? (wide ? keptSection : null);
  /** 고친 항목만 따로 든다 — 손대지 않은 항목은 늘 서버 값을 보여 주므로, 다른 기기에서 바꾼 것을 옛 값으로 되돌리지 않는다 */
  const [edits, setEdits] = React.useState<Edits>(keptEdits);
  const [toast, setToast] = React.useState<{ text: string; undo?: Partial<AppSettings> } | null>(null);
  const [busy, setBusy] = React.useState(false);
  const draft: AppSettings = { ...settings, ...edits };
  const changed = (Object.keys(edits) as TypedKey[]).filter((k) => !same(edits[k], settings[k]));

  React.useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(() => setToast(null), toast.undo ? 6000 : 2500);
    return () => window.clearTimeout(t);
  }, [toast]);

  const keep = (f: (e: Edits) => Edits) => setEdits((e) => (keptEdits = f(e)));
  const open = (k: SectionId | null) => {
    if (k) keptSection = k;
    setPicked(k);
    window.scrollTo(0, 0);
  };

  /** 글자 입력 — 원래대로 되돌려 적으면 고친 것으로 치지 않는다 */
  const edit = (p: Edits) =>
    keep((e) => {
      const next = { ...e, ...p };
      for (const k of Object.keys(p) as TypedKey[]) if (same(next[k], settings[k])) delete next[k];
      return next;
    });

  const fail = (e: unknown) => alert(`저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);

  /** 체크·목록·명단 — 바로 저장하고 잠시 되돌릴 수 있게 한다 */
  const patch = async (p: Partial<AppSettings>, undoing = false) => {
    const undo = Object.fromEntries(Object.keys(p).map((k) => [k, settings[k as keyof AppSettings]])) as Partial<AppSettings>;
    try {
      await updateSettings(p);
      setToast(undoing ? { text: "되돌렸습니다" } : { text: "저장했습니다", undo });
    } catch (e) {
      setToast(null);
      fail(e);
    }
  };

  const saveAll = async () => {
    const codes = (edits.hazardFactors ?? []).flatMap((f) => f.types.map((t) => t.code.trim()));
    const dup = [...new Set(codes.filter((c, i) => codes.indexOf(c) !== i))];
    if (dup.length && !confirm(`분류표에 같은 유형 번호가 있습니다: ${dup.join(", ")}\n평가표에는 앞의 것만 나옵니다. 그래도 저장할까요?`)) return;
    const sent = edits;
    setBusy(true);
    try {
      await updateSettings(tidy(sent));
      // 저장하는 사이에 더 고친 것은 남긴다
      keep((e) => Object.fromEntries(Object.entries(e).filter(([k, v]) => v !== sent[k as TypedKey])) as Edits);
      setToast({ text: "저장했습니다" });
    } catch (e) {
      fail(e); // 고친 내용은 그대로 남는다
    } finally {
      setBusy(false);
    }
  };

  const current = SECTIONS.find((s) => s.key === section);
  useDetailHead(current?.label, () => open(null), wide || !current);

  const on = (v: Record<string, boolean>, keys: readonly { key: string }[]) => `${keys.length}가지 중 ${keys.filter((k) => v[k.key]).length}가지 켜짐`;
  const summary: Record<SectionId, string> = {
    login: "직원 비밀번호, 관리자 이름",
    notice: `작업중지권 전광판 ${settings.tickers.stopWork ? "켜짐" : "꺼짐"} · 로그인 공지 ${!settings.loginNotice ? "없음" : settings.tickers.login ? "켜짐" : "꺼짐"}`,
    staff: `${settings.staff.length}명 · 관리감독자 ${settings.roles.supervisors.length} · 승인자 ${settings.roles.approvers.length}`,
    perm: on(settings.permissions, PERMS),
    push: `관리자 ${on(settings.notifications, ALERTS)} · 직원 서명 알림 ${settings.signAlert.on ? (settings.signAlert.instant ? "켜짐(즉시 포함)" : "켜짐") : "꺼짐"}`,
    lists: `공정명 ${settings.processes.length} · 조치상태 ${settings.statuses.length} · 담당자 ${settings.owners.length}`,
    risk: `고위험군 ${settings.risk.threshold}점 이상 · 요인구분 ${settings.hazardFactors.length}`,
    routine: `위험요인 ${settings.tbmRisks.length} · 교육내용 ${settings.educationTopics.length}`,
  };
  const touched = (s: (typeof SECTIONS)[number]) => (s.edits as readonly TypedKey[]).some((k) => changed.includes(k));
  const maxScore = Math.max(...draft.risk.likelihood.map((s) => s.value)) * Math.max(...draft.risk.severity.map((s) => s.value));

  const body: Record<SectionId, () => React.ReactNode> = {
    login: () => (
      <>
        <StaffLoginCard />
        <Box title="관리자 이름" desc="관리자로 로그인했을 때 화면에 보이는 이름과 직책입니다. 아차사고를 조치완료로 바꿀 때 조치자 칸에도 채워집니다.">
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="이름" value={draft.profile.name} onChange={(name) => edit({ profile: { ...draft.profile, name } })} />
            <Field label="직책" value={draft.profile.role} onChange={(role) => edit({ profile: { ...draft.profile, role } })} />
          </div>
        </Box>
      </>
    ),
    notice: () => (
      <>
        <Box title="전광판 켜기·끄기" desc="꺼도 아래에 적어 둔 문구는 그대로 남습니다. 다시 켜면 그 문구가 나옵니다.">
          <Checks items={TICKERS} value={settings.tickers} onChange={(tickers) => void patch({ tickers })} />
        </Box>
        <Box title="로그인 화면 공지사항" desc="로그인 화면의 로고 아래에 보입니다. 비우면 숨겨집니다.">
          <Textarea aria-label="로그인 화면 공지사항" rows={4} maxLength={2000} value={draft.loginNotice} onChange={(e) => edit({ loginNotice: e.target.value })} placeholder="예: 11월 20일 18시~20시 시스템 점검이 있습니다." />
        </Box>
        <Box title="작업중지권 전광판 문구" desc="작업중지권 화면 맨 위에 흐르는 글입니다. 한 줄에 한 문장씩 적습니다. 비우면 기본 문구가 나옵니다."
          action={<Button variant="outline" size="sm" className="shrink-0" onClick={() => edit({ stopWorkTicker: DEFAULT_STOPWORK_TICKER })}>기본 문구</Button>}>
          <Textarea aria-label="작업중지권 전광판 문구" rows={6} maxLength={3000} value={draft.stopWorkTicker} onChange={(e) => edit({ stopWorkTicker: e.target.value })} placeholder={DEFAULT_STOPWORK_TICKER} />
        </Box>
      </>
    ),
    staff: () => !wide ? (
      <StaffPhone value={{ staff: settings.staff, staffTeams: settings.staffTeams, roles: settings.roles }} onChange={(v) => void patch(v)} />
    ) : (
      <Box title={`직원 ${settings.staff.length}명`} desc="월간 게시용 보고서의 열람 명단과 작업평가·TBM·일일교육의 이름 고르기에 쓰입니다. 관리감독자는 TBM 리더로, 승인자는 작업평가 승인과 인쇄물 결재란에 나옵니다.">
        <StaffEditor value={{ staff: settings.staff, staffTeams: settings.staffTeams, roles: settings.roles }} onChange={(v) => void patch(v)} />
      </Box>
    ),
    perm: () => (
      <Box title="직원 권한" desc="이름으로 로그인한 직원과 게스트가 할 수 있는 일입니다. 설정과 백업·복원은 켤 수 없고 늘 관리자만 씁니다.">
        <Checks items={PERMS} value={settings.permissions} onChange={(permissions) => void patch({ permissions })} />
      </Box>
    ),
    push: () => (
      <>
        <Box title="직원 서명 알림" desc="내 서명함에 서명할 문서가 남은 직원의 휴대폰으로 알려 줍니다. 남은 서명이 없는 직원에게는 가지 않습니다.">
          <SignAlertEditor value={settings.signAlert} text={cleanSignText(draft.signAlertText)} onChange={(signAlert) => void patch({ signAlert })}>
            <div className="space-y-3">
              <Label className="block">알림 문구</Label>
              <Input aria-label="알림 제목" maxLength={40} value={draft.signAlertText.title} placeholder={DEFAULT_SIGN_TEXT.title} onChange={(e) => edit({ signAlertText: { ...draft.signAlertText, title: e.target.value } })} />
              <Textarea aria-label="알림 내용" rows={2} maxLength={120} value={draft.signAlertText.body} placeholder={DEFAULT_SIGN_TEXT.body} onChange={(e) => edit({ signAlertText: { ...draft.signAlertText, body: e.target.value } })} />
              <p className="text-[13px] break-keep text-muted-foreground">{"{이름}은 직원 이름으로, {건수}는 남은 문서 수로 바뀝니다. 비우면 기본 문구가 나갑니다."}</p>
            </div>
          </SignAlertEditor>
        </Box>
        <Box title="관리자 알림 · 이 기기" desc="아래 종류의 알림은 관리자만 받습니다. 받을 기기마다 한 번씩 켜야 합니다."><PushDeviceToggle /></Box>
        <Box title="관리자 알림 종류" desc="여기서 끄면 모든 기기에 오지 않습니다."><Checks items={ALERTS} value={settings.notifications} onChange={(notifications) => void patch({ notifications })} /></Box>
      </>
    ),
    lists: () => (
      <>
        <Box title="기본값" desc="새 평가표와 유해위험정보를 만들 때 자동으로 채워집니다. 소속은 순회점검 참석자 명단에 들어갑니다.">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            <Field label="기관명" value={draft.org.orgName} placeholder="○○시 상하수도사업소" onChange={(orgName) => edit({ org: { ...draft.org, orgName } })} />
            <Field label="대상시설" value={draft.org.facility} placeholder="○○공공하수처리시설" onChange={(facility) => edit({ org: { ...draft.org, facility } })} />
            <Field label="소속" value={draft.org.dept} placeholder="○○사업소" onChange={(dept) => edit({ org: { ...draft.org, dept } })} />
          </div>
        </Box>
        <Box title="고르기 목록" desc="입력 화면에서 고르는 항목입니다. 여기서 빼도 이미 적은 문서는 바뀌지 않습니다.">
          <div className="space-y-5">
            <div className="space-y-2"><Label className="block">공정명</Label><ListEditor value={settings.processes} onChange={(processes) => void patch({ processes })} placeholder="예: 침사지 설비 점검" /></div>
            <div className="space-y-2">
              <Label className="block">조치상태</Label>
              <ListEditor value={settings.statuses} locked={STATUSES} onChange={(statuses) => void patch({ statuses })} placeholder="예: 보류" />
              <p className="text-[13px] text-muted-foreground">미조치·조치중·개선완료는 완료율 계산에 쓰여 뺄 수 없습니다.</p>
            </div>
            <div className="space-y-2"><Label className="block">담당자</Label><ListEditor value={settings.owners} onChange={(owners) => void patch({ owners })} placeholder="예: 김안전" /></div>
          </div>
        </Box>
        <SurveyBackfillCard />
      </>
    ),
    risk: () => (
      <>
        <Box title="점수 기준" desc="기준점을 바꾸면 고위험군 목록이 바로 다시 계산됩니다.">
          <div className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="risk-threshold" className="block">고위험군 기준점 (이 점수 이상, 최대 {maxScore})</Label>
              <ThresholdInput value={draft.risk.threshold} max={maxScore} onChange={(threshold) => edit({ risk: { ...draft.risk, threshold } })} />
            </div>
            <div className="space-y-2"><Label className="block">가능성(빈도)</Label><ScaleEditor value={draft.risk.likelihood} onChange={(likelihood) => edit({ risk: { ...draft.risk, likelihood } })} /></div>
            <div className="space-y-2"><Label className="block">중대성(강도)</Label><ScaleEditor value={draft.risk.severity} onChange={(severity) => edit({ risk: { ...draft.risk, severity } })} /></div>
          </div>
        </Box>
        <Box title="유해위험요인 분류표" desc="요인구분 이름은 위험분류로, 유형 번호는 위험코드로 평가표에 나옵니다. 여기서 빼도 이미 적은 문서는 바뀌지 않습니다."
          action={<Button variant="outline" size="sm" className="shrink-0" onClick={() => { if (confirm("분류표를 기본값으로 되돌릴까요? 저장을 눌러야 반영됩니다.")) edit({ hazardFactors: DEFAULT_SETTINGS.hazardFactors }); }}>기본값 복원</Button>}>
          <FactorEditor value={draft.hazardFactors} onChange={(hazardFactors) => edit({ hazardFactors })} />
        </Box>
      </>
    ),
    routine: () => (
      <>
        <Box title="팀별 작업명" desc="되풀이하는 작업을 등록해 두면 TBM의 작업내용에서 버튼으로 고를 수 있습니다.">
          <div className="space-y-4">
            {JOB_TEAMS.map((team) => (
              <div key={team} className="space-y-2">
                <Label className="block">{team}</Label>
                <ListEditor value={settings.workNames[team] ?? []} onChange={(v) => void patch({ workNames: { ...settings.workNames, [team]: v } })} placeholder="예: 침전지 슬러지 수집기 점검" />
              </div>
            ))}
          </div>
        </Box>
        <Box title="TBM 위험요인" desc="TBM에서 위험요인을 고르면 여기 적은 안전대책이 후보로 나옵니다.">
          <TbmRiskEditor value={draft.tbmRisks} onChange={(tbmRisks) => edit({ tbmRisks })} />
        </Box>
        <Box title="일일교육 실시자" desc="일일교육을 새로 등록할 때 미리 채워집니다. 이미 등록한 문서는 바뀌지 않습니다.">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="직명" placeholder="예: 운영팀장" value={draft.educationDefaults.instructorRole} onChange={(instructorRole) => edit({ educationDefaults: { ...draft.educationDefaults, instructorRole } })} />
            <Field label="교육실시자" placeholder="예: 김안전" value={draft.educationDefaults.instructorName} onChange={(instructorName) => edit({ educationDefaults: { ...draft.educationDefaults, instructorName } })} />
            <Field label="교육 장소" placeholder="예: 관리동 사무실" value={draft.educationDefaults.place} onChange={(place) => edit({ educationDefaults: { ...draft.educationDefaults, place } })} />
          </div>
        </Box>
        <Box title="일일교육 내용" desc="일일교육을 새로 등록할 때 채워집니다. 근거 조항은 인쇄물에 빨간 글씨로 붙습니다.">
          <EducationTopicEditor value={draft.educationTopics} onChange={(educationTopics) => edit({ educationTopics })} />
        </Box>
      </>
    ),
  };

  const dot = <span className="size-2 shrink-0 rounded-full bg-[#b34700]" role="img" aria-label="저장하지 않은 내용 있음" />;

  return (
    <div className={cn("space-y-4", changed.length > 0 && !current && "pb-20")}>
      <PageHead desc="항목을 골라 바꿉니다. 체크와 목록은 바로 저장되고, 글자를 고치면 아래에 저장 버튼이 나옵니다." />
      {!current && (
        <ul className="divide-y overflow-hidden rounded-2xl border bg-card">
          {SECTIONS.map((s) => (
            <li key={s.key}>
              <button type="button" onClick={() => open(s.key)} className="flex min-h-16 w-full items-center gap-3 px-4 py-2.5 text-left active:bg-muted">
                <span className="min-w-0 flex-1"><b className="flex items-center gap-2 text-base">{s.label}{touched(s) && dot}</b><span className="block truncate text-[13px] text-muted-foreground">{summary[s.key]}</span></span>
                <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {current && (
        <div className="gap-6 lg:grid lg:grid-cols-[176px_minmax(0,1fr)] lg:items-start">
          <nav aria-label="설정 항목" className="hidden flex-wrap gap-1.5 md:mb-4 md:flex lg:sticky lg:top-20 lg:mb-0 lg:flex-col lg:gap-0.5">
            {SECTIONS.map((s) => (
              <button key={s.key} type="button" aria-current={s.key === section ? "page" : undefined} onClick={() => open(s.key)}
                className={cn("flex h-11 items-center gap-2 rounded-xl px-3.5 text-[15px] whitespace-nowrap transition-colors max-lg:border lg:justify-between", s.key === section ? "border-ink bg-ink font-bold text-white" : "font-medium hover:bg-muted")}>
                {s.label}{touched(s) && dot}
              </button>
            ))}
          </nav>
          <div key={section} className="max-w-4xl min-w-0 space-y-4">{body[current.key]()}</div>
        </div>
      )}
      {(toast || changed.length > 0) && (
        <div className={cn("no-print pointer-events-none z-30 mx-auto flex max-w-xl flex-col gap-2 max-md:fixed max-md:inset-x-3 md:sticky md:bottom-4", current ? "max-md:bottom-[calc(12px+env(safe-area-inset-bottom))]" : "max-md:bottom-[calc(72px+env(safe-area-inset-bottom))]")}>
          {toast && (
            <div role="status" className="pointer-events-auto mx-auto flex min-h-11 w-fit items-center gap-1 rounded-2xl bg-ink pl-4 text-sm font-bold text-white shadow-lg">
              {toast.text}
              {toast.undo ? <button type="button" onClick={() => void patch(toast.undo!, true)} className="h-11 px-4 font-bold text-[#5fe3b5]">되돌리기</button> : <span className="pr-4" />}
            </div>
          )}
          {changed.length > 0 && (
            <div className="pointer-events-auto flex items-center gap-2 rounded-2xl border bg-background p-2 pl-4 shadow-lg">
              <p className="min-w-0 flex-1 text-[13px] leading-tight text-muted-foreground"><b className="block text-sm text-foreground">저장하지 않은 내용</b><span className="block truncate">{changed.map((k) => TYPED[k]).join(", ")}</span></p>
              <Button variant="outline" disabled={busy} onClick={() => { if (confirm(`고친 내용을 버릴까요? (${changed.map((k) => TYPED[k]).join(", ")})`)) keep(() => ({})); }}>취소</Button>
              <Button disabled={busy} onClick={() => void saveAll()}>{busy ? "저장 중…" : "저장"}</Button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
