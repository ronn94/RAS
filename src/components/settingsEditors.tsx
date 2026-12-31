/** 설정 화면의 편집기들(2026-12-30, 설정 화면에서 나눔) */
import * as React from "react";
import { Bell, BellOff, ChevronDown, X } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Input, Label, Select, Textarea } from "@/components/ui";
import type { AppSettings, ScaleLabel } from "@/lib/settings";
import { JOB_TEAMS } from "@/lib/jobAssessment";
import type { EducationTopic, TbmRisk } from "@/lib/routine";
import type { HazardFactor } from "@/lib/types";
import { saveStaffPassword } from "@/lib/auth";
import { backfillSurveysFromNotes, sendTestPush } from "@/lib/db";
import { adminPushOn, needsHomeScreenOnIOS, pushSupported, subscribePush, unsubscribePush } from "@/lib/push";
import { cn } from "@/lib/utils";

/**
 * 직원 명단(2026-12-30) — 이름·소속·역할을 한 줄에서 고친다. 예전에는 같은 명단이 네 번(이름·관리감독자·승인자·소속) 되풀이됐다.
 * 역할을 아무도 고르지 않으면 그 역할의 선택 목록에는 직원 전원이 뜬다(supervisorNames·approverNames)
 */
export type StaffPart = Pick<AppSettings, "staff" | "staffTeams" | "roles">;
/** 명단 고치기 — PC의 한 줄 편집과 휴대폰의 아래 창(staffPhone.tsx)이 같이 쓴다 */
export function staffEdit(value: StaffPart, onChange: (v: StaffPart) => void) {
  const { staff, staffTeams, roles } = value;
  const add = (names: string[], team = "") =>
    onChange({ ...value, staff: [...staff, ...names], staffTeams: team ? { ...staffTeams, ...Object.fromEntries(names.map((n) => [n, team])) } : staffTeams });
  const remove = (name: string) =>
    // 명단이 정본이다 — 빠진 사람은 소속과 역할에서도 함께 뺀다
    onChange({
      staff: staff.filter((n) => n !== name),
      staffTeams: Object.fromEntries(Object.entries(staffTeams).filter(([n]) => n !== name)),
      roles: { supervisors: roles.supervisors.filter((n) => n !== name), approvers: roles.approvers.filter((n) => n !== name) },
    });
  const setTeam = (name: string, team: string) => {
    const next = { ...staffTeams };
    if (team) next[name] = team;
    else delete next[name];
    onChange({ ...value, staffTeams: next });
  };
  const toggleRole = (k: "supervisors" | "approvers", name: string) =>
    onChange({ ...value, roles: { ...roles, [k]: roles[k].includes(name) ? roles[k].filter((n) => n !== name) : [...roles[k], name] } });
  const none = [!roles.supervisors.length && "관리감독자", !roles.approvers.length && "승인자"].filter(Boolean);
  /** 고를 수 있는 소속 — 기본 네 팀과, 예전에 적어 둔 다른 이름 */
  const teams: string[] = [...new Set([...JOB_TEAMS, ...staff.map((n) => staffTeams[n]).filter(Boolean)])];
  return { add, remove, setTeam, toggleRole, none, teams };
}
export function StaffEditor({ value, onChange }: { value: StaffPart; onChange: (v: StaffPart) => void }) {
  const [draft, setDraft] = React.useState("");
  const { staff, staffTeams, roles } = value;
  const ed = staffEdit(value, onChange), { remove, setTeam, toggleRole, none } = ed;
  // 쉼표로 여러 명을 한꺼번에 넣을 수 있다
  const names = [...new Set(draft.split(",").map((n) => n.trim()).filter(Boolean))];
  const fresh = names.filter((n) => !staff.includes(n));
  const add = () => {
    if (!fresh.length) return;
    ed.add(fresh);
    setDraft("");
  };

  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); add(); }}>
        <Input className="max-w-xs" aria-label="추가할 직원 이름" placeholder="이름 (여러 명은 쉼표로)" value={draft} onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && e.nativeEvent.isComposing) e.preventDefault(); }} />
        <Button type="submit" variant="outline" disabled={!fresh.length}>추가</Button>
      </form>
      {names.length > fresh.length && <p role="status" className="text-xs text-destructive">이미 명단에 있습니다: {names.filter((n) => staff.includes(n)).join(", ")}</p>}
      {staff.length > 0 && none.length > 0 && <p className="text-sm break-keep text-muted-foreground">{none.join("와 ")}를 아무도 고르지 않아, 고르는 칸에 직원 전원이 나옵니다.</p>}
      {staff.length === 0 ? <p className="text-sm text-muted-foreground">직원이 없습니다</p> : (
        <ul className="divide-y rounded-xl border">
          {[...staff].sort((a, b) => a.localeCompare(b, "ko")).map((name) => (
            <li key={name} className="flex flex-wrap items-center gap-x-2 gap-y-1.5 py-2 pr-1 pl-3 md:flex-nowrap md:py-1.5">
              <b className="min-w-0 flex-1 truncate text-[15px] md:max-w-40">{name}</b>
              <Select aria-label={`${name} 소속`} value={staffTeams[name] ?? ""} onChange={(e) => setTeam(name, e.target.value)}
                className={cn("w-32 md:h-9", staffTeams[name] ? "font-bold" : "text-muted-foreground")}>
                <option value="">소속 없음</option>
                {[...new Set([...JOB_TEAMS, ...(staffTeams[name] ? [staffTeams[name]] : [])])].map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
              <span className="flex gap-1.5 max-md:order-last max-md:basis-full">
                {([["supervisors", "관리감독자"], ["approvers", "승인자"]] as const).map(([k, l]) => {
                  const on = roles[k].includes(name);
                  return (
                    <button key={k} type="button" aria-pressed={on} aria-label={`${name} ${l}`} onClick={() => toggleRole(k, name)}
                      className={cn("h-11 rounded-full border px-3.5 text-sm font-bold whitespace-nowrap transition-colors max-md:flex-1 md:h-9", on ? "border-ink bg-ink text-white" : "border-field bg-background font-medium text-muted-foreground hover:bg-muted")}>
                      {l}
                    </button>
                  );
                })}
              </span>
              <Button variant="ghost" size="icon-sm" className="shrink-0 text-muted-foreground max-md:size-11 md:ml-auto" aria-label={`${name} 명단에서 빼기`} onClick={() => remove(name)}><X className="size-4" /></Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

/** 고위험군 기준점 — 지우고 다시 칠 수 있게 치는 글자는 따로 두고, 올바른 점수일 때만 넘긴다 */
export function ThresholdInput({ value, max, onChange }: { value: number; max: number; onChange: (v: number) => void }) {
  const [text, setText] = React.useState(String(value));
  React.useEffect(() => setText(String(value)), [value]);
  return (
    <Input id="risk-threshold" type="number" inputMode="numeric" min={1} max={max} className="max-w-28" value={text}
      onChange={(e) => {
        setText(e.target.value);
        const n = Number(e.target.value);
        if (Number.isInteger(n) && n >= 1 && n <= max) onChange(n);
      }}
      onBlur={() => setText(String(value))} />
  );
}

/** 직원 로그인 비밀번호(2026-12-30) — 정하기 전에는 이름만으로, 정하면 이름과 비밀번호로 들어온다.
    비밀번호는 앱 설정과 따로 저장되고 다시 내려오지 않으므로, 여기서는 쓰는 중인지만 보여 준다 */
export function StaffLoginCard() {
  const [on, setOn] = React.useState<boolean | null>(null);
  const [pw, setPw] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [msg, setMsg] = React.useState("");
  React.useEffect(() => { fetch("/api/auth/notice").then((r) => r.json()).then((d: { staff?: boolean }) => setOn(!!d.staff)).catch(() => setMsg("상태를 불러오지 못했습니다.")); }, []);

  const run = async (password: string | null) => {
    setBusy(true);
    setMsg("");
    try {
      await saveStaffPassword(password);
      setOn(password !== null);
      setPw("");
      setMsg(password === null ? "해제했습니다. 이제 직원은 이름만으로 로그인합니다." : "저장했습니다. 이제 직원은 이름과 이 비밀번호로 로그인합니다.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          직원 로그인 비밀번호
          {on !== null && <span className={cn("rounded-md px-2 py-0.5 text-xs font-bold", on ? "bg-accent text-accent-foreground" : "bg-muted text-muted-foreground")}>{on ? "사용 중" : "사용 안 함"}</span>}
        </CardTitle>
        <CardDescription>
          모든 직원이 같이 쓰는 비밀번호입니다. 해제하면 누구나 이름만 적고 들어올 수 있습니다.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <form className="flex flex-wrap items-end gap-2" onSubmit={(e) => { e.preventDefault(); void run(pw); }}>
          <div className="w-full space-y-1.5 sm:w-72">
            <Label htmlFor="staff-pw">{on ? "새 비밀번호" : "비밀번호"}</Label>
            <Input id="staff-pw" autoComplete="off" minLength={4} maxLength={50} placeholder="4자 이상" value={pw} onChange={(e) => setPw(e.target.value)} />
          </div>
          <Button type="submit" disabled={busy || on === null || pw.length < 4}>{on ? "비밀번호 변경" : "비밀번호 사용"}</Button>
          {on && <Button variant="outline" disabled={busy} onClick={() => { if (confirm("직원 비밀번호를 해제할까요? 누구나 이름만 적고 들어올 수 있게 됩니다.")) void run(null); }}>해제</Button>}
        </form>
        {msg && <p role="status" className="text-sm text-muted-foreground">{msg}</p>}
      </CardContent>
    </Card>
  );
}


/** 이 기기가 지금 알림을 받고 있는지 켜고 끄는 버튼 — 계정 설정(종류별 on/off)과는 별개다 */
export function PushDeviceToggle() {
  const [subscribed, setSubscribed] = React.useState<boolean | null>(null); // null = 확인 중
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [testMsg, setTestMsg] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    if (!pushSupported()) {
      setSubscribed(false);
      return;
    }
    setSubscribed(await adminPushOn().catch(() => false));
  }, []);

  React.useEffect(() => {
    void refresh();
  }, [refresh]);

  const toggle = async () => {
    setBusy(true);
    setError(null);
    try {
      if (subscribed) await unsubscribePush();
      else await subscribePush();
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  if (!pushSupported()) {
    return <p className="text-sm text-muted-foreground">이 브라우저는 푸시 알림을 지원하지 않습니다.</p>;
  }

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
        {subscribed ? <Bell className="size-4 shrink-0" /> : <BellOff className="size-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-0 flex-1 basis-48 text-sm break-keep">
          {subscribed === null ? "확인 중…" : subscribed ? "이 기기에서 알림을 받고 있습니다" : "이 기기는 알림을 받지 않습니다"}
        </span>
        <Button size="sm" variant={subscribed ? "outline" : "default"} disabled={busy || subscribed === null} onClick={() => void toggle()}>
          {busy ? "처리 중…" : subscribed ? "알림 끄기" : "알림 켜기"}
        </Button>
        {subscribed && (
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void sendTestPush()
                .then((r) => setTestMsg(r.sent > 0 ? "테스트 알림을 보냈습니다. 잠시 후 확인해 보세요." : "보낼 기기가 없습니다."))
                .catch((e) => setTestMsg(e instanceof Error ? e.message : String(e)))
            }
          >
            테스트 알림
          </Button>
        )}
      </div>
      {needsHomeScreenOnIOS() && (
        <p className="text-xs text-muted-foreground">
          iOS에서는 공유 버튼 → &lsquo;홈 화면에 추가&rsquo;로 설치한 뒤 그 아이콘으로 열어야 알림을 켤 수 있습니다.
        </p>
      )}
      {error && <p className="text-xs text-destructive">{error}</p>}
      {testMsg && <p className="text-xs text-muted-foreground">{testMsg}</p>}
    </div>
  );
}


/** 위험성평가표에 비고='설문'으로만 남고 실제 설문지로 등록되지 않았던 옛 행을 지금 등록한다.
    몇 번을 눌러도 안전하다 — 이미 등록된 행은 서버가 자동으로 건너뛴다 */
export function SurveyBackfillCard() {
  const [busy, setBusy] = React.useState(false);
  const [result, setResult] = React.useState<{ registered: number; skipped: number } | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  const run = async () => {
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      setResult(await backfillSurveysFromNotes());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          옛 설문 일괄 등록
        </CardTitle>
        <CardDescription>
          엑셀로 올린 평가표에서 비고에 &lsquo;설문&rsquo;이라고만 남은 행을 설문지 목록에 등록합니다. 이미 등록된 행은
          건너뛰므로 여러 번 눌러도 됩니다.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Button variant="outline" disabled={busy} onClick={() => void run()}>
          {busy ? "등록 중…" : "지금 등록"}
        </Button>
        {result && (
          <p className="text-sm text-muted-foreground">
            새로 등록 {result.registered}건 · 이미 등록돼 건너뜀 {result.skipped}건
          </p>
        )}
        {error && <p className="text-sm text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}

/** 문자열 목록 편집기 (공정명·조치상태·담당자) */
export function ListEditor({
  value,
  onChange,
  placeholder,
  locked = [],
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
  /** 화면이 이름으로 찾아 쓰는 값이라 뺄 수 없는 항목 */
  locked?: readonly string[];
}) {
  const [draft, setDraft] = React.useState("");

  const v = draft.trim();
  const dup = !!v && value.includes(v);
  const add = () => {
    if (!v || dup) return;
    onChange([...value, v]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((item) => (
          <span
            key={item}
            className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-2xl bg-secondary px-2.5 py-1 text-xs font-medium break-keep text-secondary-foreground max-md:min-h-9 max-md:py-0 max-md:text-[13px] max-md:has-[button]:pr-0"
          >
            {item}
            {!locked.includes(item) && <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== item))}
              className="grid size-9 shrink-0 place-content-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:size-4"
              aria-label={`${item} 삭제`}
            >
              <X className="size-3" />
            </button>}
          </span>
        ))}
        {value.length === 0 && <span className="text-xs text-muted-foreground">항목이 없습니다</span>}
      </div>
      <div className="flex gap-2">
        <Input
          className="max-w-xs"
          placeholder={placeholder}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // 한글을 조합하는 중의 Enter는 글자를 끝맺는 키다 — 그대로 추가하면 마지막 글자가 한 번 더 들어간다
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button variant="outline" disabled={!v || dup} onClick={add}>추가</Button>
      </div>
      {dup && <p role="status" className="text-xs text-destructive">이미 있는 항목입니다.</p>}
    </div>
  );
}


/** 척도 라벨 편집기 (가능성·중대성) */
export function ScaleEditor({ value, onChange }: { value: ScaleLabel[]; onChange: (v: ScaleLabel[]) => void }) {
  return (
    <div className="grid gap-1.5">
      {value.map((s) => (
        <div key={s.value} className="flex items-center gap-2">
          <span className="w-9 shrink-0 text-sm font-bold tabular-nums">{s.value}점</span>
          <GrowInput
            className="min-w-0 flex-1"
            aria-label={`${s.value}점 설명`}
            value={s.label}
            onChange={(e) => onChange(value.map((x) => (x.value === s.value ? { ...x, label: e.target.value } : x)))}
          />
        </div>
      ))}
    </div>
  );
}


/** 한 줄 입력칸인데, 글이 칸보다 길면 잘리지 않고 아래로 늘어난다(높이 맞춤은 Textarea가 한다) */
function GrowInput({ className, onChange, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <Textarea
      rows={1}
      className={cn("min-h-11 resize-none overflow-hidden py-2 leading-6 break-keep md:min-h-10 md:py-[7px]", className)}
      onKeyDown={(e) => { if (e.key === "Enter" && !e.nativeEvent.isComposing) e.preventDefault(); }}
      onChange={(e) => { e.target.value = e.target.value.replace(/\n/g, " "); onChange?.(e); }}
      {...props}
    />
  );
}

/**
 * 유해위험요인 분류표 편집기 — 요인구분(번호+이름)과 그 아래 유해위험유형(번호+이름).
 * 원본 서식(SSI-602-06 양식4-1)이 기본값이고, 번호·이름 모두 직접 고칠 수 있다.
 * 요인구분 이름이 곧 위험분류이므로, 이름을 바꾸면 입력 화면 드롭다운도 함께 바뀐다.
 */
export function FactorEditor({ value, onChange }: { value: HazardFactor[]; onChange: (v: HazardFactor[]) => void }) {
  const patchFactor = (i: number, p: Partial<HazardFactor>) =>
    onChange(value.map((f, idx) => (idx === i ? { ...f, ...p } : f)));
  /** '조치사항' 펼침 상태 — 유형마다 몇 개씩 있어 기본은 접어 둔다 */
  const [openActions, setOpenActions] = React.useState<Set<string>>(new Set());
  const toggleActions = (key: string) =>
    setOpenActions((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  /** 펼친 요인구분 — 유형까지 다 펴면 화면이 너무 길어 접어 둔다 */
  const [openTypes, setOpenTypes] = React.useState<Set<number>>(new Set());
  const toggleTypes = (i: number) =>
    setOpenTypes((prev) => {
      const next = new Set(prev);
      if (!next.delete(i)) next.add(i);
      return next;
    });
  /** 지우면 뒤 순번이 당겨져 다른 요인구분이 펼쳐지므로 모두 접는다 */
  const removeFactor = (i: number) => {
    if (!confirm(`'${value[i].name || value[i].no}' 요인구분과 그 아래 유형 ${value[i].types.length}개를 목록에서 뺄까요?`)) return;
    setOpenTypes(new Set());
    setOpenActions(new Set());
    onChange(value.filter((_, idx) => idx !== i));
  };

  return (
    <div className="space-y-3">
      {value.map((f, i) => (
        <div key={i} className="rounded-xl bg-muted/40 p-3">
          <div className="flex items-center gap-2">
            <Input
              className="w-14 shrink-0 px-2 text-center"
              value={f.no}
              onChange={(e) => patchFactor(i, { no: e.target.value })}
              aria-label="요인구분 번호"
            />
            <Input
              className="min-w-0 flex-1 md:max-w-48"
              value={f.name}
              onChange={(e) => patchFactor(i, { name: e.target.value })}
              aria-label="요인구분 이름 (위험분류)"
              placeholder="예: 기계적"
            />
            <Button variant="ghost" className="hidden md:inline-flex" aria-expanded={openTypes.has(i)} onClick={() => toggleTypes(i)}>
              유형 {f.types.length}개
              <ChevronDown className={cn("transition-transform", openTypes.has(i) && "rotate-180")} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto shrink-0 text-destructive hover:text-destructive"
              onClick={() => removeFactor(i)}
              aria-label={`${f.name} 요인구분 삭제`}
            >
              <X className="size-3.5" />
            </Button>
          </div>

          <Button variant="ghost" className="mt-1.5 w-full justify-between md:hidden" aria-expanded={openTypes.has(i)} onClick={() => toggleTypes(i)}>
            유형 {f.types.length}개
            <ChevronDown className={cn("transition-transform", openTypes.has(i) && "rotate-180")} />
          </Button>

          {/* key — 펼칠 때 새로 그려 이름 칸 높이를 보이는 상태에서 다시 잰다(구형 Safari) */}
          <div key={openTypes.has(i) ? "open" : "shut"} className={cn("mt-2 space-y-3 md:space-y-1.5 md:pl-4", !openTypes.has(i) && "hidden")}>
            {f.types.map((t, j) => {
              const key = `${i}-${j}`;
              const open = openActions.has(key);
              return (
                <div key={j}>
                  {/* 휴대폰은 두 줄 — 번호·이름·삭제 / 조치사항. 한 줄에 두면 번호와 이름이 잘린다(2026-12-30) */}
                  <div className="flex flex-wrap items-center gap-x-2 md:flex-nowrap">
                    <Input
                      className="w-14 shrink-0 px-1 text-center md:w-20"
                      value={t.code}
                      onChange={(e) =>
                        patchFactor(i, {
                          types: f.types.map((x, k) => (k === j ? { ...x, code: e.target.value } : x)),
                        })
                      }
                      aria-label="유해위험유형 번호"
                    />
                    <GrowInput
                      className="min-w-0 flex-1 md:max-w-md"
                      value={t.label}
                      onChange={(e) =>
                        patchFactor(i, {
                          types: f.types.map((x, k) => (k === j ? { ...x, label: e.target.value } : x)),
                        })
                      }
                      aria-label="유해위험유형 이름"
                      placeholder="예: 부딪힘"
                    />
                    <Button variant="ghost" size="sm" className="text-xs max-md:order-last max-md:ml-16 max-md:basis-[calc(100%-4rem)] max-md:justify-start" aria-expanded={open} onClick={() => toggleActions(key)}>
                      조치사항 {t.actions.length}개 {open ? "숨기기" : "펼치기"}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      className="ml-auto shrink-0 text-destructive hover:text-destructive"
                      onClick={() => patchFactor(i, { types: f.types.filter((_, k) => k !== j) })}
                      aria-label={`${t.code} 유형 삭제`}
                    >
                      <X className="size-3.5" />
                    </Button>
                  </div>
                  {open && (
                    <div className="mt-1.5 mb-1 rounded-xl bg-background p-2.5 md:pl-6">
                      <p className="mb-1.5 text-xs text-muted-foreground">
                        작업평가에서 이 위험분류를 고르면 후보로 뜨는 '현재 조치사항' 항목입니다.
                      </p>
                      <ListEditor
                        value={t.actions}
                        onChange={(v) =>
                          patchFactor(i, { types: f.types.map((x, k) => (k === j ? { ...x, actions: v } : x)) })
                        }
                        placeholder="예: 비상정지(버튼, 와이어 등) 확인"
                      />
                    </div>
                  )}
                </div>
              );
            })}
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                // 새 번호는 "요인번호.다음순번" — 중간 것을 지웠어도 남은 번호와 겹치지 않게 가장 큰 순번 다음으로
                patchFactor(i, {
                  types: [...f.types, { code: `${f.no}.${Math.max(0, ...f.types.map((t) => Number(t.code.split(".")[1]) || 0)) + 1}`, label: "", actions: [] }],
                })
              }
            >
              유형 추가
            </Button>
          </div>
        </div>
      ))}

      <Button
        variant="outline"
        onClick={() => { setOpenTypes((o) => new Set(o).add(value.length)); onChange([...value, { no: String(Math.max(0, ...value.map((f) => Number(f.no) || 0)) + 1), name: "", types: [] }]); }}
      >
        요인구분 추가
      </Button>
    </div>
  );
}

/**
 * 일일교육 교육내용 편집기 — 매일 아침조회에서 읽는 기본 항목.
 *
 * 줄마다 '근거 조항'을 따로 둔다 — 원본 서식에서 조항은 내용 아래에 빨간 글씨로
 * 덧붙기 때문에, 한 칸에 뭉뚱그리면 인쇄물에서 그 모양을 낼 수 없다.
 */
export function EducationTopicEditor({
  value,
  onChange,
}: {
  value: EducationTopic[];
  onChange: (v: EducationTopic[]) => void;
}) {
  const patch = (i: number, p: Partial<EducationTopic>) =>
    onChange(value.map((t, x) => (x === i ? { ...t, ...p } : t)));

  return (
    <div className="space-y-2">
      {value.length === 0 ? (
        <p className="rounded-xl bg-muted/40 px-3 py-2.5 text-sm text-muted-foreground">
          기본 교육내용이 비어 있습니다. 등록 화면에서 매번 직접 적게 됩니다.
        </p>
      ) : (
        value.map((t, i) => (
          <div key={i} className="flex items-start gap-2">
            <span className="mt-2 w-4 shrink-0 text-center text-sm text-muted-foreground">•</span>
            <div className="grid flex-1 gap-1.5 sm:grid-cols-[1fr_16rem]">
              <Input value={t.text} placeholder="교육내용" onChange={(e) => patch(i, { text: e.target.value })} />
              <Input
                value={t.note}
                placeholder="근거 조항 (선택)"
                onChange={(e) => patch(i, { note: e.target.value })}
              />
            </div>
            <Button
              variant="ghost"
              size="icon-sm"
              className="mt-1 shrink-0 text-destructive hover:text-destructive"
              onClick={() => onChange(value.filter((_, x) => x !== i))}
              aria-label="줄 삭제"
            >
              <X className="size-3.5" />
            </Button>
          </div>
        ))
      )}
      <Button variant="outline" size="sm" onClick={() => onChange([...value, { text: "", note: "" }])}>
        줄 추가
      </Button>
    </div>
  );
}

/**
 * TBM 위험요인 편집기 — 위험요인 이름과 그 아래 안전대책 후보.
 *
 * 위험요인의 `key`는 화면에 내보이지 않는다. 이미 그 키로 저장된 TBM이 있어서
 * 이름을 바꿔도 지난 문서가 깨지지 않아야 하기 때문이다(새로 추가할 때만 키를 만든다).
 */
export function TbmRiskEditor({ value, onChange }: { value: TbmRisk[]; onChange: (v: TbmRisk[]) => void }) {
  const [open, setOpen] = React.useState<Set<string>>(new Set());
  const toggle = (key: string) =>
    setOpen((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const patchRisk = (i: number, p: Partial<TbmRisk>) =>
    onChange(value.map((r, idx) => (idx === i ? { ...r, ...p } : r)));

  return (
    <div className="space-y-2">
      {value.map((r, i) => (
        <div key={r.key} className="rounded-xl bg-muted/40 p-3">
          {/* 휴대폰은 두 줄 — 이름·삭제 / 안전대책 */}
          <div className="flex flex-wrap items-center gap-x-2 md:flex-nowrap">
            <Input
              className="min-w-0 flex-1 md:max-w-xs"
              value={r.label}
              onChange={(e) => patchRisk(i, { label: e.target.value })}
              aria-label="위험요인 이름"
              placeholder="예: 떨어짐/추락"
            />
            <Button variant="ghost" className="max-md:order-last max-md:basis-full max-md:justify-between" aria-expanded={open.has(r.key)} onClick={() => toggle(r.key)}>
              안전대책 {r.measures.length}개
              <ChevronDown className={cn("transition-transform", open.has(r.key) && "rotate-180")} />
            </Button>
            <Button
              variant="ghost"
              size="icon-sm"
              className="ml-auto text-destructive hover:text-destructive"
              onClick={() => onChange(value.filter((_, idx) => idx !== i))}
              aria-label={`${r.label} 위험요인 삭제`}
            >
              <X className="size-3.5" />
            </Button>
          </div>
          {open.has(r.key) && (
            <div className="mt-2 rounded-xl bg-background p-2.5">
              <ListEditor
                value={r.measures}
                onChange={(measures) => patchRisk(i, { measures })}
                placeholder="예: 안전대 부착설비 이상유무"
              />
            </div>
          )}
        </div>
      ))}
      <Button
        variant="outline"
        onClick={() => onChange([...value, { key: crypto.randomUUID().slice(0, 8), label: "", measures: [] }])}
      >
        위험요인 추가
      </Button>
    </div>
  );
}
