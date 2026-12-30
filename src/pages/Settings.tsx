import { PageHead } from "@/components/pageHead";
import { teamTone, DEFAULT_STOPWORK_TICKER } from "@/lib/settings";
import * as React from "react";
import { Bell, BellOff, ChevronDown, ListPlus, Plus, RotateCcw, X } from "lucide-react";
import { Button, Card, CardContent, CardDescription, CardHeader, CardTitle, Checkbox, Input, Label, Textarea } from "@/components/ui";
import { DEFAULT_SETTINGS, type AppSettings, type ScaleLabel } from "@/lib/settings";
import { JOB_TEAMS } from "@/lib/jobAssessment";
import type { EducationTopic, TbmRisk } from "@/lib/routine";
import { cn } from "@/lib/utils";
import type { HazardFactor } from "@/lib/types";
import { currentSubscription, needsHomeScreenOnIOS, pushSupported, subscribePush, unsubscribePush } from "@/lib/push";
import { backfillSurveysFromNotes, sendTestPush } from "@/lib/db";

/** 위험성평가표에 비고='설문'으로만 남고 실제 설문지로 등록되지 않았던 옛 행을 지금 등록한다.
    몇 번을 눌러도 안전하다 — 이미 등록된 행은 서버가 자동으로 건너뛴다 */
function SurveyBackfillCard() {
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
        <CardTitle className="flex items-center gap-2">
          <ListPlus className="size-4" /> 설문지 일괄 등록
        </CardTitle>
        <CardDescription>
          위험성평가표에 엑셀로 일괄 입력되면서 비고에 &lsquo;설문&rsquo;이라고만 남고 실제 설문지로는
          등록되지 않았던 옛 행을 지금 [의견청취 → 설문지] 목록에 등록합니다. 검토상태는 &lsquo;반영&rsquo;,
          평가표 이관 여부는 &lsquo;이관됨&rsquo;으로 표시됩니다. 이미 등록된 행은 자동으로 건너뛰므로
          여러 번 눌러도 안전합니다.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-2">
        <Button disabled={busy} onClick={() => void run()}>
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
import { useStore } from "@/store";
import { saveStaffPassword } from "@/lib/auth";

/** 직원 로그인 비밀번호(2026-12-30) — 정하기 전에는 이름만으로, 정하면 이름과 비밀번호로 들어온다.
    비밀번호는 앱 설정과 따로 저장되고 다시 내려오지 않으므로, 여기서는 쓰는 중인지만 보여 준다 */
function StaffLoginCard() {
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
          정하기 전에는 누구나 이름만 적고 들어옵니다. 정하면 이름과 이 비밀번호가 모두 맞아야 합니다. 비밀번호는 모든 직원이 같이 씁니다.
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
function PushDeviceToggle() {
  const [subscribed, setSubscribed] = React.useState<boolean | null>(null); // null = 확인 중
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [testMsg, setTestMsg] = React.useState<string | null>(null);

  const refresh = React.useCallback(async () => {
    if (!pushSupported()) {
      setSubscribed(false);
      return;
    }
    setSubscribed(!!(await currentSubscription()));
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
      <div className="flex items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
        {subscribed ? <Bell className="size-4 shrink-0" /> : <BellOff className="size-4 shrink-0 text-muted-foreground" />}
        <span className="flex-1 text-sm">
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

/** 게시용 보고서 서명표의 기본 칸 수 — MonthlyReportSheet의 SIGN_MIN_SLOTS와 같은 값 */
const SIGN_SLOTS = 24;

/** 문자열 목록 편집기 (공정명·조치상태·담당자) */
function ListEditor({
  value,
  onChange,
  placeholder,
}: {
  value: string[];
  onChange: (v: string[]) => void;
  placeholder: string;
}) {
  const [draft, setDraft] = React.useState("");

  const add = () => {
    const v = draft.trim();
    if (!v || value.includes(v)) return;
    onChange([...value, v]);
    setDraft("");
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5">
        {value.map((item) => (
          <span
            key={item}
            className="inline-flex min-h-7 max-w-full items-center gap-1 rounded-2xl bg-secondary px-2.5 py-1 text-xs font-medium break-keep text-secondary-foreground max-md:py-0 max-md:pr-0 max-md:text-[13px]"
          >
            {item}
            <button
              type="button"
              onClick={() => onChange(value.filter((x) => x !== item))}
              className="grid size-9 shrink-0 place-content-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground md:size-4"
              aria-label={`${item} 삭제`}
            >
              <X className="size-3" />
            </button>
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
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button variant="outline" size="icon" onClick={add} aria-label="항목 추가">
          <Plus />
        </Button>
      </div>
    </div>
  );
}

/**
 * 직원 명단 안에서 역할(관리감독자·승인자)을 지정하는 토글 목록.
 *
 * 아무도 고르지 않으면 그 역할의 드롭다운에는 **직원 전원**이 뜬다 — 지정하기 전까지
 * 아무것도 못 고르는 상태를 만들지 않기 위해서다(`supervisorNames`/`approverNames`).
 */
function RolePicker({
  title,
  hint,
  staff,
  picked,
  onChange,
}: {
  title: string;
  hint: string;
  staff: string[];
  picked: string[];
  onChange: (v: string[]) => void;
}) {
  const toggle = (name: string) =>
    onChange(picked.includes(name) ? picked.filter((n) => n !== name) : [...picked, name]);

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-baseline gap-x-2">
        <Label>{title}</Label>
        <span className="text-xs text-muted-foreground">{hint}</span>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {staff.map((name) => (
          <button
            key={name}
            type="button"
            onClick={() => toggle(name)}
            aria-pressed={picked.includes(name)}
            className={cn(
              "h-11 rounded-full border px-3.5 text-sm font-bold transition-colors md:h-10",
              picked.includes(name)
                ? "border-ink bg-ink text-white"
                : "border-field bg-background hover:bg-muted",
            )}
          >
            {name}
          </button>
        ))}
      </div>
      {picked.length === 0 && (
        <p className="text-xs text-muted-foreground">아무도 지정하지 않아 지금은 직원 전원이 후보로 뜹니다.</p>
      )}
    </div>
  );
}

/** 척도 라벨 편집기 (가능성·중대성) */
function ScaleEditor({ value, onChange }: { value: ScaleLabel[]; onChange: (v: ScaleLabel[]) => void }) {
  return (
    <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
      {value.map((s) => (
        <div key={s.value} className="space-y-1.5">
          <Label className="text-xs text-muted-foreground">{s.value}점</Label>
          <Input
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
      onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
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
function FactorEditor({ value, onChange }: { value: HazardFactor[]; onChange: (v: HazardFactor[]) => void }) {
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

  /** 휴대폰에서 펼친 요인구분 — 유형까지 다 펴면 화면이 너무 길어 접어 둔다(PC는 늘 펼침) */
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
            <span className="hidden text-xs whitespace-nowrap text-muted-foreground md:inline">유형 {f.types.length}개</span>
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
          <div key={openTypes.has(i) ? "open" : "shut"} className={cn("mt-2 space-y-3 md:block md:space-y-1.5 md:pl-4", !openTypes.has(i) && "max-md:hidden")}>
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
                // 새 번호는 "요인번호.다음순번"으로 미리 채워 준다
                patchFactor(i, {
                  types: [...f.types, { code: `${f.no}.${f.types.length + 1}`, label: "", actions: [] }],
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
        onClick={() => onChange([...value, { no: String(value.length + 1), name: "", types: [] }])}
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
function EducationTopicEditor({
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
        <Plus className="size-3.5" /> 줄 추가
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
function TbmRiskEditor({ value, onChange }: { value: TbmRisk[]; onChange: (v: TbmRisk[]) => void }) {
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
          <div className="flex items-center gap-2">
            <Input
              className="max-w-xs"
              value={r.label}
              onChange={(e) => patchRisk(i, { label: e.target.value })}
              aria-label="위험요인 이름"
              placeholder="예: 떨어짐/추락"
            />
            <Button variant="ghost" size="sm" className="text-xs" onClick={() => toggle(r.key)}>
              안전대책 {r.measures.length}개 {open.has(r.key) ? "숨기기" : "펼치기"}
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
        <Plus /> 위험요인 추가
      </Button>
    </div>
  );
}

/** 저장 버튼이 붙는 섹션과 그 섹션이 들고 있는 설정 키 */
type SectionKey =
  | "profile"
  | "org"
  | "hazardFactors"
  | "risk"
  | "tbmRisks"
  | "educationTopics"
  | "educationDefaults"
  | "loginNotice"
  | "stopWorkTicker";

export function SettingsPage() {
  const { settings, updateSettings } = useStore();
  const [saved, setSaved] = React.useState<string | null>(null);
  /**
   * 글자를 치는 칸은 화면 안에서만 고치고(draft) '저장'을 눌러야 서버로 보낸다 —
   * 한 자마다 저장하면 타이핑이 끊긴다(실제로 겪은 문제).
   * 체크박스·목록 추가삭제처럼 한 번에 끝나는 조작은 지금처럼 바로 저장한다.
   */
  const [draft, setDraft] = React.useState<AppSettings>(settings);

  // 다른 기기에서 바뀌었거나 즉시저장이 끝나면 아직 안 고친 부분만 따라간다
  React.useEffect(() => {
    setDraft((d) => {
      const next = { ...settings };
      for (const k of ["profile", "org", "hazardFactors", "risk", "tbmRisks", "educationTopics", "educationDefaults", "loginNotice", "stopWorkTicker"] as SectionKey[]) {
        if (JSON.stringify(d[k]) !== JSON.stringify(settings[k])) (next as Record<string, unknown>)[k] = d[k];
      }
      return next;
    });
  }, [settings]);

  const flash = (label: string) => {
    setSaved(label);
    window.setTimeout(() => setSaved(null), 1500);
  };

  /** 체크박스·목록처럼 한 번에 끝나는 조작 — 바로 저장한다 */
  const patch = async (p: Partial<AppSettings>) => {
    setDraft((d) => ({ ...d, ...p }));
    await updateSettings(p);
    flash("저장됨");
  };

  /** 글자 입력 — 화면 안에서만 고친다 */
  const edit = (p: Partial<AppSettings>) => setDraft((d) => ({ ...d, ...p }));

  const dirty = (k: SectionKey) => JSON.stringify(draft[k]) !== JSON.stringify(settings[k]);
  const anyDirty = (
    ["profile", "org", "hazardFactors", "risk", "tbmRisks", "educationTopics", "educationDefaults", "loginNotice", "stopWorkTicker"] as SectionKey[]
  ).some(dirty);

  const save = async (k: SectionKey, label: string) => {
    try {
      await updateSettings({ [k]: draft[k] } as Partial<AppSettings>);
      flash(`${label} 저장됨`);
    } catch (e) {
      // 실패해도 draft는 그대로 두어 입력한 내용이 날아가지 않는다
      alert(`저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** 저장하지 않은 변경이 있으면 화면을 떠날 때 알려 준다 */
  React.useEffect(() => {
    if (!anyDirty) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [anyDirty]);

  /** 카드 오른쪽 위에 붙는 저장 버튼 — 아이콘만, 고친 게 있을 때만 켜진다 */
  const SaveButton = ({ section, label }: { section: SectionKey; label: string }) => (
    <Button
      size="sm"
      variant={dirty(section) ? "default" : "outline"}
      disabled={!dirty(section)}
      onClick={() => void save(section, label)}
      aria-label={`${label} 저장`}
      title={dirty(section) ? `${label} 저장` : "바뀐 내용이 없습니다"}
    >
      저장
    </Button>
  );

  return (
    <div className="space-y-4">
      <PageHead desc={<>기관 기본값·목록·위험성 기준을 바꿉니다. 글자를 고친 항목은 각 카드의 <strong>저장</strong>을 눌러야 반영됩니다.</>} />
      <p className="text-sm text-muted-foreground md:hidden">글자를 고친 항목은 각 카드의 <strong>저장</strong>을 눌러야 반영됩니다.</p>
      {saved && <p role="status" className="text-sm font-bold text-accent-foreground">{saved}</p>}

      {/* 계정 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle>계정</CardTitle>
          <CardDescription>
            아이디·비밀번호로 로그인되어 있습니다. 아래 이름·직책은 사이드바 표시와 인쇄물 기본값에만 쓰입니다.
          </CardDescription>
          </div>
          <SaveButton section="profile" label="계정" />
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="space-y-1.5">
            <Label>이름</Label>
            <Input
              value={draft.profile.name}
              onChange={(e) => edit({ profile: { ...draft.profile, name: e.target.value } })}
            />
          </div>
          <div className="space-y-1.5">
            <Label>직책</Label>
            <Input
              value={draft.profile.role}
              onChange={(e) => edit({ profile: { ...draft.profile, role: e.target.value } })}
            />
          </div>
        </CardContent>
      </Card>

      <StaffLoginCard />

      {/* 로그인 화면 공지사항 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>로그인 화면 공지사항</CardTitle>
            <CardDescription>로그인 화면의 로고와 로그인 칸 사이에 보입니다. 비우면 공지 칸이 숨겨집니다.</CardDescription>
          </div>
          <SaveButton section="loginNotice" label="공지사항" />
        </CardHeader>
        <CardContent>
          <Textarea rows={4} maxLength={2000} value={draft.loginNotice} onChange={(e) => edit({ loginNotice: e.target.value })} placeholder="예: 11월 20일 18시~20시 시스템 점검이 있습니다." />
        </CardContent>
      </Card>

      {/* 작업중지권 전광판 문구(2026-12-04) */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>작업중지권 전광판 문구</CardTitle>
            <CardDescription>작업중지권 화면 맨 위 전광판에 흐르는 글입니다. 한 줄에 한 문장씩 적으면 사이에 ■ 표시를 넣어 이어 흘립니다. 비우면 기본 문구(산업안전보건법 제51·52조)가 나옵니다.</CardDescription>
          </div>
          <div className="flex shrink-0 gap-2">
            <Button variant="outline" size="sm" onClick={() => edit({ stopWorkTicker: DEFAULT_STOPWORK_TICKER })}>기본값 복원</Button>
            <SaveButton section="stopWorkTicker" label="전광판 문구" />
          </div>
        </CardHeader>
        <CardContent>
          <Textarea rows={6} maxLength={3000} value={draft.stopWorkTicker} onChange={(e) => edit({ stopWorkTicker: e.target.value })} placeholder={DEFAULT_STOPWORK_TICKER} />
        </CardContent>
      </Card>

      {/* 기본값 · 조직정보 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle>기본값 · 조직정보</CardTitle>
          <CardDescription>
            새 평가표·유해위험정보를 만들 때 자동으로 채워집니다. 기본 소속은 순회점검 참석자 명단에 들어갑니다.
          </CardDescription>
          </div>
          <SaveButton section="org" label="기본값" />
        </CardHeader>
        <CardContent className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div className="space-y-1.5">
            <Label>기관명</Label>
            <Input
              value={draft.org.orgName}
              onChange={(e) => edit({ org: { ...draft.org, orgName: e.target.value } })}
              placeholder="○○시 상하수도사업소"
            />
          </div>
          <div className="space-y-1.5">
            <Label>기본 대상시설</Label>
            <Input
              value={draft.org.facility}
              onChange={(e) => edit({ org: { ...draft.org, facility: e.target.value } })}
              placeholder="○○공공하수처리시설"
            />
          </div>
          <div className="space-y-1.5">
            <Label>기본 소속</Label>
            <Input
              value={draft.org.dept}
              onChange={(e) => edit({ org: { ...draft.org, dept: e.target.value } })}
              placeholder="○○사업소"
            />
          </div>
        </CardContent>
      </Card>

      {/* 게스트 권한 */}
      <Card>
        <CardHeader>
          <CardTitle>게스트 권한</CardTitle>
          <CardDescription>
            이름으로 로그인한 직원과 게스트 접속에 켠 항목만 허용합니다. 설정·백업·복원
            화면과 전체 초기화는 항상 막혀 있습니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-wrap gap-4">
          {(
            [
              { key: "edit", label: "편집", hint: "항목 추가·수정" },
              { key: "delete", label: "삭제", hint: "행·평가표·유해위험정보 삭제" },
              { key: "photo", label: "사진 첨부", hint: "개선 전·후 사진 업로드·삭제" },
              { key: "survey", label: "설문지 제출", hint: "의견청취 설문지 작성·수정·삭제" },
              { key: "stopwork", label: "작업중지 요청", hint: "작업중지 요청서 작성·수정 (근로자의 법정 권리)" },
              { key: "jobAssessment", label: "작업평가", hint: "작업 위험성평가 등록·수정·참여자 서명" },
              { key: "routine", label: "상시평가 (TBM)", hint: "TBM 등록·수정·삭제·참석자 서명" },
              {
                key: "education",
                label: "상시평가 (일일교육)",
                hint: "일일교육 등록·수정·삭제 — 기본은 꺼짐(관리자 전용). 참석자 서명은 위 TBM 권한을 함께 쓴다",
              },
            ] as const
          ).map((p) => (
            <label key={p.key} className="flex items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
              <Checkbox
                checked={settings.permissions[p.key]}
                onChange={(e) => void patch({ permissions: { ...settings.permissions, [p.key]: e.target.checked } })}
              />
              <span>
                <span className="block text-sm font-medium">{p.label}</span>
                <span className="block text-xs text-muted-foreground">{p.hint}</span>
              </span>
            </label>
          ))}
        </CardContent>
      </Card>

      {/* 알림 */}
      <Card>
        <CardHeader>
          <CardTitle>알림</CardTitle>
          <CardDescription>
            관리자 전용입니다. 종류별 스위치는 계정 전체에 적용되고, 실제로 이 기기가 받을지는 아래에서 따로 켭니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <PushDeviceToggle />
          <div className="flex flex-wrap gap-4">
            {(
              [
                { key: "dueDate", label: "개선기한 초과·임박", hint: "매일 오전 8시 · 해결될 때까지 반복" },
                { key: "stopworkStale", label: "작업중지 장기 미해제", hint: "24시간 이상 · 매일 오전 8시 반복" },
                { key: "newSurvey", label: "설문지 제출", hint: "등록되는 즉시" },
                { key: "newStopwork", label: "작업중지·우선조치 신규 접수", hint: "등록되는 즉시" },
              ] as const
            ).map((p) => (
              <label key={p.key} className="flex items-center gap-2.5 rounded-xl bg-muted/40 px-3 py-2.5">
                <Checkbox
                  checked={settings.notifications[p.key]}
                  onChange={(e) => void patch({ notifications: { ...settings.notifications, [p.key]: e.target.checked } })}
                />
                <span>
                  <span className="block text-sm font-medium">{p.label}</span>
                  <span className="block text-xs text-muted-foreground">{p.hint}</span>
                </span>
              </label>
            ))}
          </div>
        </CardContent>
      </Card>

      {/* 목록 편집 */}
      <Card>
        <CardHeader>
          <CardTitle>목록 편집</CardTitle>
          <CardDescription>
            공정명·조치상태·담당자는 입력 화면의 드롭다운에 나옵니다. 이미 입력된 값은 목록에서 빼도 남아 있습니다.
            위험분류는 아래 &lsquo;유해위험요인 분류표&rsquo;에서 관리합니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-2">
            <Label>공정명</Label>
            <ListEditor
              value={settings.processes}
              onChange={(v) => void patch({ processes: v })}
              placeholder="예: 침사지 설비 점검"
            />
          </div>
          <div className="space-y-2">
            <Label>조치상태</Label>
            <ListEditor value={settings.statuses} onChange={(v) => void patch({ statuses: v })} placeholder="예: 보류" />
          </div>
          <div className="space-y-2">
            <Label>담당자</Label>
            <ListEditor value={settings.owners} onChange={(v) => void patch({ owners: v })} placeholder="예: 김안전" />
          </div>
        </CardContent>
      </Card>

      {/* 유해위험요인 분류표 — 위험분류와 위험코드의 정본 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle>유해위험요인 분류표</CardTitle>
          <CardDescription>
            <strong>요인구분 이름</strong>은 위험분류로, <strong>유형 번호</strong>는 평가표의 위험코드로 나옵니다. 목록에서 빼도 이미 입력된 값은 남아 있습니다.
          </CardDescription>
          </div>
          <SaveButton section="hazardFactors" label="분류표" />
        </CardHeader>
        <CardContent className="space-y-3">
          <FactorEditor value={draft.hazardFactors} onChange={(v) => edit({ hazardFactors: v })} />
          <Button
            variant="ghost"
            size="sm"
            className="text-muted-foreground"
            onClick={() => {
              if (confirm("분류표를 기본값으로 되돌릴까요? 직접 고친 번호·이름은 사라집니다.")) {
                edit({ hazardFactors: DEFAULT_SETTINGS.hazardFactors });
              }
            }}
          >
            <RotateCcw /> 기본값 복원
          </Button>
        </CardContent>
      </Card>

      {/* 직원 명단 — 월간 게시용 보고서의 열람 서명표 */}
      <Card>
        <CardHeader>
          <CardTitle>직원 명단 (열람 명단)</CardTitle>
          <CardDescription>
            대시보드의 월간 게시용 보고서 아래쪽 &lsquo;열람 명단&rsquo; 서명표에 들어갑니다. 인쇄할 때 이름
            가나다순으로 정렬되며, {SIGN_SLOTS}명까지는 빈 칸을 채워 표 크기를 고정합니다. 담당자 목록과는 별개입니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <ListEditor
              value={settings.staff}
              onChange={(v) =>
                // 명단에서 빠진 사람은 역할에서도 함께 뺀다 — 명단이 정본이다
                void patch({
                  staff: v,
                  staffTeams: Object.fromEntries(Object.entries(settings.staffTeams).filter(([n]) => v.includes(n))),
                  roles: {
                    supervisors: settings.roles.supervisors.filter((n) => v.includes(n)),
                    approvers: settings.roles.approvers.filter((n) => v.includes(n)),
                  },
                })
              }
              placeholder="예: 김하수"
            />
            <p className="text-xs text-muted-foreground">현재 {settings.staff.length}명</p>
          </div>

          {settings.staff.length > 0 && (
            <div className="space-y-3 border-t border-border/60 pt-3">
              <RolePicker
                title="관리감독자"
                hint="TBM 리더로 고를 수 있는 사람입니다."
                staff={settings.staff}
                picked={settings.roles.supervisors}
                onChange={(supervisors) => void patch({ roles: { ...settings.roles, supervisors } })}
              />
              <RolePicker
                title="승인자"
                hint="작업평가의 승인자와 인쇄물 결재란의 ‘승인’에 들어갈 사람입니다. 내 서명함에서 여러 문서를 일괄 서명할 수 있습니다."
                staff={settings.staff}
                picked={settings.roles.approvers}
                onChange={(approvers) => void patch({ roles: { ...settings.roles, approvers } })}
              />
              {/* 소속 — 참여자 명단에서 이름 옆 작은 색 태그로 보인다(2026-11-15) */}
              <div className="space-y-1.5">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <Label>소속</Label>
                  <span className="text-xs text-muted-foreground">작업평가 참여자 명단에서 이름 옆에 색 태그로 보입니다.</span>
                </div>
                <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3 lg:grid-cols-4">
                  {[...settings.staff].sort((a, b) => a.localeCompare(b, "ko")).map((name) => (
                    <label key={name} className="flex items-center gap-2 rounded-xl border px-2 py-1 text-sm">
                      <span className="min-w-0 flex-1 truncate">{name}</span>
                      <select
                        className={cn("h-7 rounded-full px-2 text-xs ring-1", settings.staffTeams[name] ? teamTone(settings.staffTeams[name]) : "bg-transparent text-muted-foreground ring-border")}
                        value={settings.staffTeams[name] ?? ""}
                        onChange={(e) => {
                          const next = { ...settings.staffTeams };
                          if (e.target.value) next[name] = e.target.value;
                          else delete next[name];
                          void patch({ staffTeams: next });
                        }}
                      >
                        <option value="">소속 없음</option>
                        {JOB_TEAMS.map((t) => (
                          <option key={t} value={t}>{t}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {/* 팀별 작업명 — TBM 등록 화면에서 토글 버튼으로 뜬다 */}
      <Card>
        <CardHeader>
          <CardTitle>팀별 작업명</CardTitle>
          <CardDescription>
            되풀이하는 작업 이름을 팀마다 등록해 두면, TBM 등록 화면의 &lsquo;작업내용&rsquo;에서 버튼으로 골라
            쓸 수 있습니다. 목록에 없는 작업은 그때그때 직접 적습니다.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {JOB_TEAMS.map((team) => (
            <div key={team} className="space-y-2">
              <Label>{team}</Label>
              <ListEditor
                value={settings.workNames[team] ?? []}
                onChange={(v) => void patch({ workNames: { ...settings.workNames, [team]: v } })}
                placeholder="예: 침전지 슬러지 수집기 점검"
              />
            </div>
          ))}
        </CardContent>
      </Card>

      {/* 위험성 기준 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
          <CardTitle>위험성 기준</CardTitle>
          <CardDescription>
            고위험군 기준점을 바꾸면 고위험군 목록과 평가코드 자동 부여가 즉시 다시 계산됩니다.
          </CardDescription>
          </div>
          <SaveButton section="risk" label="위험성 기준" />
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="space-y-1.5">
            <Label>고위험군 기준점 (이 점수 이상)</Label>
            <Input
              type="number"
              min={1}
              max={25}
              className="max-w-28"
              value={draft.risk.threshold}
              onChange={(e) =>
                edit({
                  risk: { ...draft.risk, threshold: Math.max(1, Number(e.target.value) || DEFAULT_SETTINGS.risk.threshold) },
                })
              }
            />
          </div>
          <div className="space-y-2">
            <Label>가능성(빈도) 척도</Label>
            <ScaleEditor
              value={draft.risk.likelihood}
              onChange={(v) => edit({ risk: { ...draft.risk, likelihood: v } })}
            />
          </div>
          <div className="space-y-2">
            <Label>중대성(강도) 척도</Label>
            <ScaleEditor
              value={draft.risk.severity}
              onChange={(v) => edit({ risk: { ...draft.risk, severity: v } })}
            />
          </div>
        </CardContent>
      </Card>

      {/* TBM 위험요인 — 상시평가(TBM)에서 고르는 위험요인과 그에 딸린 안전대책 후보 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <CardTitle>TBM 위험요인</CardTitle>
            <CardDescription>
              상시평가 → TBM에서 고르는 위험요인입니다. 위험요인을 고르면 여기 적힌 안전대책이 후보로 뜹니다.
            </CardDescription>
          </div>
          <SaveButton section="tbmRisks" label="TBM 위험요인" />
        </CardHeader>
        <CardContent>
          <TbmRiskEditor value={draft.tbmRisks} onChange={(v) => edit({ tbmRisks: v })} />
        </CardContent>
      </Card>

      {/* 일일교육 교육내용 — 상시평가(일일교육) 등록 화면의 기본 교육내용 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <CardTitle>일일교육 교육내용</CardTitle>
            <CardDescription>
              상시평가 → 일일교육을 등록하면 이 목록이 교육내용에 채워집니다. 그날만 다르게 적는 것은 등록 화면에서
              바로 고칠 수 있습니다. 근거 조항은 인쇄물에 빨간 글씨로 덧붙습니다.
            </CardDescription>
          </div>
          <SaveButton section="educationTopics" label="일일교육 교육내용" />
        </CardHeader>
        <CardContent>
          <EducationTopicEditor value={draft.educationTopics} onChange={(v) => edit({ educationTopics: v })} />
        </CardContent>
      </Card>

      {/* 일일교육 실시자 기본값 — 늘 같은 사람이 같은 자리에서 하므로 등록 때 미리 채운다 */}
      <Card>
        <CardHeader className="flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1 space-y-1.5">
            <CardTitle>일일교육 실시자</CardTitle>
            <CardDescription>
              일일교육을 새로 등록할 때 실시자·장소 칸에 미리 채워지는 값입니다. 그날 다르면 등록 화면에서 고쳐 쓰면
              됩니다(이미 등록된 문서는 바뀌지 않습니다).
            </CardDescription>
          </div>
          <SaveButton section="educationDefaults" label="일일교육 실시자" />
        </CardHeader>
        <CardContent className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label>직명</Label>
            <Input
              className="mt-1"
              value={draft.educationDefaults.instructorRole}
              placeholder="예: 운영팀장"
              onChange={(e) =>
                edit({ educationDefaults: { ...draft.educationDefaults, instructorRole: e.target.value } })
              }
            />
          </div>
          <div>
            <Label>교육실시자</Label>
            <Input
              className="mt-1"
              value={draft.educationDefaults.instructorName}
              placeholder="예: 김원동"
              onChange={(e) =>
                edit({ educationDefaults: { ...draft.educationDefaults, instructorName: e.target.value } })
              }
            />
          </div>
          <div>
            <Label>교육실시 장소</Label>
            <Input
              className="mt-1"
              value={draft.educationDefaults.place}
              placeholder="예: 관리동 사무실"
              onChange={(e) => edit({ educationDefaults: { ...draft.educationDefaults, place: e.target.value } })}
            />
          </div>
        </CardContent>
      </Card>


      <SurveyBackfillCard />
    </div>
  );
}
