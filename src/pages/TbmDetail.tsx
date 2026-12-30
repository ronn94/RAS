/**
 * TBM 작성 화면(2026-12-25 새 짜임) — 작업 정보 → 참석자 → 위험·대책 → 확인 4단계, 작업평가와 같은 틀이다.
 *
 * 위험·대책은 휴대폰·태블릿이면 고른 위험요인을 진행선으로 이어 하나씩, 넓은 PC(useSplit)는
 * 대책을 모두 펼쳐 나란히 둔다.
 *
 * 필수 규칙은 원본 프로그램과 같다 — **고른 위험요인마다 안전대책을 하나 이상** 골라야
 * 등록된다. 위험요인만 찍고 대책을 비워 두면 회의록으로서 의미가 없기 때문이다.
 */
import * as React from "react";
import { Check, Ellipsis, Plus, Printer, Trash2, TriangleAlert } from "lucide-react";
import { Button, Input, Select, Textarea } from "@/components/ui";
import { SignatureField } from "@/components/signature";
import { Popup } from "@/components/shell";
import { BlankLine, CARD, CheckLine, Field, LINK, MENU_ROW, Need, RAIL_ADD, SheetView, StaffPicker, StepRail, Toggle, Totals, WriteFoot, WriteHead, chip, toggleIn } from "@/components/writeSteps";
import { TbmContinuousSheet, TbmSheet } from "@/print/TbmSheet";
import {
  TBM_PMIS_GROUPS,
  TBM_PMIS_ITEMS,
  TBM_WORK_TYPES,
  emptyTbmParticipant,
  hasMeasureFor,
  measureValue,
  tbmMissing,
  tbmWorkLine,
  type Tbm,
  type TbmParticipant,
  type TbmRisk,
} from "@/lib/routine";
import { supervisorNames, workNamesOf } from "@/lib/settings";
import { JOB_TEAMS } from "@/lib/jobAssessment";
import { cn, scrollPageTop } from "@/lib/utils";
import { useDetailHead, useMedia, useSplit } from "@/components/pageHead";
import { useSigner } from "@/components/signGuard";
import { signRefusal } from "@/lib/signRule";
import { useStore } from "@/store";
import { printDoc } from "@/lib/printDoc";

const STEPS = ["작업 정보", "참석자", "위험·대책", "확인"] as const;

/** 빈칸이 있는 단계 — 여기 없는 것은 1단계(작업 정보)다 */
const STEP_OF: Record<string, number> = { "TBM 리더": 2, "참석자(1명 이상)": 2, 위험요인: 3, "PMIS Check(8항목 전부)": 4 };
type Blank = { label: string; step: number; risk?: string };

export function TbmDetail({
  tbm,
  isNew,
  onDone,
}: {
  tbm: Tbm;
  isNew?: boolean;
  onDone: (saved: boolean) => void;
}) {
  const { settings, saveRoutine, identity, canRoutine, jobAssessments } = useStore();
  useDetailHead();
  const wide = useSplit();
  const phone = useMedia("(max-width: 767px)");
  const [draft, setDraft] = React.useState<Tbm>(tbm);
  const [step, setStep] = React.useState(1);
  /** 좁은 화면에서 대책을 적고 있는 위험요인 — 비어 있으면 '위험요인 고르기' */
  const [riskKey, setRiskKey] = React.useState("");
  const [saving, setSaving] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const isAdmin = identity.role === "admin";
  const readOnly = !!draft.locked && !isAdmin;
  const canWrite = canRoutine && !readOnly;

  const patch = (p: Partial<Tbm>) => setDraft((d) => ({ ...d, ...p }));

  /** 고른 위험요인(설정 순서) — 설정에서 지워진 것도 보여야 빼거나 대책을 적을 수 있다 */
  const picked: TbmRisk[] = [
    ...settings.tbmRisks.filter((r) => draft.risks.includes(r.key)),
    ...draft.risks.filter((k) => !settings.tbmRisks.some((r) => r.key === k)).map((key) => ({ key, label: "설정에서 지운 위험요인", measures: [] })),
  ];

  // 등록 가능 기준은 화면과 저장이 어긋나지 않게 한 곳(routine.ts)에서 판단한다. 대책은 위험요인별로 풀어 보여 준다
  const blanks = tbmMissing(draft).flatMap((label): Blank[] =>
    label.startsWith("안전대책")
      ? picked.filter((r) => !hasMeasureFor(draft, r.key)).map((r) => ({ label: `${r.label} 안전대책`, step: 3, risk: r.key }))
      : [{ label, step: STEP_OF[label] ?? 1 }],
  );
  const lacks = (label: string) => blanks.some((b) => b.label === label);

  const submit = async () => {
    if (blanks.length) return;
    setSaving(true);
    try {
      await saveRoutine(draft);
      onDone(true);
    } finally {
      setSaving(false);
    }
  };

  const goBack = () => {
    if (JSON.stringify(draft) !== JSON.stringify(tbm) && !confirm("작성 중인 내용이 저장되지 않습니다. 나갈까요?")) return;
    onDone(false);
  };

  /** 위험요인을 끄면 거기 딸린 안전대책도 같이 지운다 — 남겨 두면 인쇄물에 유령 항목이 남는다 */
  const toggleRisk = (key: string) => {
    const on = draft.risks.includes(key);
    if (on && draft.customMeasures[key]?.trim() && !confirm("직접 적은 대책도 함께 지워집니다. 뺄까요?")) return;
    setDraft((d) =>
      on
        ? {
            ...d,
            risks: d.risks.filter((x) => x !== key),
            measures: d.measures.filter((m) => !m.startsWith(`${key}:`)),
            customMeasures: Object.fromEntries(Object.entries(d.customMeasures).filter(([k]) => k !== key)),
          }
        : { ...d, risks: [...d.risks, key] },
    );
    if (on && key === riskKey) setRiskKey("");
  };

  /* ── 참석자 ────────────────────────────────────────────── */
  // 소속(설정 → 직원 명단 → 소속) 순서 → 이름 순서, 소속 없는 사람은 맨 뒤 — 작업평가 참여자 명단과 같게
  const teamOf = (n: string) => settings.staffTeams?.[n] ?? "";
  const teamRank = (n: string) => { const t = teamOf(n); const i = (JOB_TEAMS as readonly string[]).indexOf(t); return t ? (i < 0 ? 50 : i) : 99; };
  const staff = [...settings.staff].sort((a, b) => teamRank(a) - teamRank(b) || a.localeCompare(b, "ko"));
  const internalNames = new Set(draft.participants.filter((p) => !p.external).map((p) => p.name.trim()));

  const toggleStaff = (name: string) =>
    setDraft((d) => {
      const found = d.participants.find((p) => !p.external && p.name.trim() === name);
      if (!found) return { ...d, participants: [...d.participants, emptyTbmParticipant(false, name)] };
      if (found.sign && !confirm(`${name} 님은 이미 서명했습니다. 명단에서 빼면 서명도 지워집니다. 계속할까요?`)) {
        return d;
      }
      return { ...d, participants: d.participants.filter((p) => p.id !== found.id) };
    });

  const selectAllStaff = () =>
    setDraft((d) => {
      const already = new Set(d.participants.filter((p) => !p.external).map((p) => p.name.trim()));
      const added = staff.filter((n) => !already.has(n) && n !== d.leaderName).map((n) => emptyTbmParticipant(false, n));
      return added.length ? { ...d, participants: [...d.participants, ...added] } : d;
    });

  const deselectAllStaff = () =>
    setDraft((d) => {
      const internals = d.participants.filter((p) => !p.external && staff.includes(p.name.trim()));
      const signed = internals.filter((p) => p.sign).length;
      if (signed > 0 && !confirm(`이미 서명한 참석자 ${signed}명도 함께 빠집니다. 계속할까요?`)) return d;
      const ids = new Set(internals.map((p) => p.id));
      return { ...d, participants: d.participants.filter((p) => !ids.has(p.id)) };
    });

  const patchParticipant = (id: string, p: Partial<TbmParticipant>) =>
    setDraft((d) => ({ ...d, participants: d.participants.map((x) => (x.id === id ? { ...x, ...p } : x)) }));

  const removeParticipant = (p: TbmParticipant) => {
    if (p.sign && !confirm("이미 받은 서명도 함께 지워집니다. 계속할까요?")) return;
    setDraft((d) => ({ ...d, participants: d.participants.filter((x) => x.id !== p.id) }));
  };

  /** 리더가 바뀌면 앞 사람의 서명은 쓸 수 없다. 리더는 참석자 명단에서 뺀다 — 인쇄물에서 서명 자리가 따로 있다 */
  const signer = useSigner();
  const setLeader = (name: string) => {
    if (draft.leaderSign && !confirm("앞 리더에게 받은 서명은 지워집니다. 리더를 바꿀까요?")) return;
    setDraft((d) => ({ ...d, leaderName: name, leaderSign: undefined, leaderSignedAt: undefined, participants: d.participants.filter((p) => p.external || p.name !== name) }));
  };

  /** 그날 등록된 작업평가 — 이으면 작업내용·위험분류를 참고할 수 있다 */
  const sameDayJobs = jobAssessments.filter((j) => j.date === draft.date);
  const linked = jobAssessments.find((j) => j.id === draft.jobAssessmentId) ?? null;

  /** 작업평가를 이으면 작업내용을 끌어온다 — 이미 적은 내용이 있으면 건드리지 않는다 */
  const linkJob = (id: string) => {
    const job = jobAssessments.find((j) => j.id === id) ?? null;
    setDraft((d) => ({
      ...d,
      jobAssessmentId: id || null,
      workDescription: d.workDescription.trim() || job?.content || "",
      team: d.team || job?.team || "",
    }));
  };

  const external = draft.participants.filter((p) => p.external);
  /** 직원 명단에서 지워진 참석자 — 단추로 보이지 않으므로 따로 보여 준다 */
  const gone = draft.participants.filter((p) => !p.external && !staff.includes(p.name.trim()));
  /** TBM 리더는 설정에서 '관리감독자'로 지정한 사람 중에서만 고른다 */
  const supervisors = supervisorNames(settings);

  /* ── 앞뒤로 가기 — 좁은 화면의 위험·대책은 고르기 → 하나씩 → 다음 단계 차례로 ── */
  const at = picked.findIndex((r) => r.key === riskKey);
  const current = picked[at] as TbmRisk | undefined;
  const nextRisk = step === 3 && !wide ? picked[at + 1] : undefined;
  const next = () => (nextRisk ? setRiskKey(nextRisk.key) : setStep((s) => Math.min(4, s + 1)));
  const prev = () => {
    if (step === 3 && !wide && current) setRiskKey(picked[at - 1]?.key ?? "");
    else setStep((s) => Math.max(1, s - 1));
  };
  const jump = (b: Blank) => {
    setStep(b.step);
    if (b.step === 3) setRiskKey(b.risk ?? "");
  };
  // 화면이 바뀌면 맨 위부터 보인다
  React.useEffect(() => { scrollPageTop(); }, [step, riskKey]);

  const title = tbmWorkLine(draft) || (isNew ? "새 TBM" : "TBM");
  const saveButton = canWrite && (
    <Button disabled={saving || blanks.length > 0} title={blanks.length ? `${blanks.map((b) => b.label).join(", ")}을(를) 채워야 합니다` : undefined} onClick={() => void submit()}>
      {saving ? "저장 중…" : isNew ? "등록" : "저장"}
    </Button>
  );
  const stepDone = (n: number) => n !== 4 && !blanks.some((b) => b.step === n);
  const riskCard = (r: TbmRisk, no?: number) => (
    <RiskCard key={r.key} risk={r} no={no} draft={draft} patch={patch} canWrite={canWrite} need={!hasMeasureFor(draft, r.key)} onRemove={() => toggleRisk(r.key)} />
  );
  const riskPicker = (
    <section className={cn(CARD, "space-y-3")}>
      <div className="flex items-center gap-2">
        <h2 className="text-base font-bold">위험요인 {picked.length > 0 ? `${picked.length}개` : "고르기"}</h2>
        {!picked.length && <Need />}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {settings.tbmRisks.map((r) => {
          const on = draft.risks.includes(r.key);
          return <button key={r.key} type="button" aria-pressed={on} disabled={!canWrite} onClick={() => toggleRisk(r.key)} className={chip(on)}>{on && <Check className="size-4" />}{r.label}</button>;
        })}
      </div>
    </section>
  );

  const leaderWhy = signRefusal({ name: draft.leaderName, external: false }, signer);
  return (
    <div className="space-y-4" data-write="">
      <WriteHead
        title={title}
        steps={STEPS}
        step={step}
        onStep={setStep}
        done={stepDone}
        blanks={canWrite ? blanks.length : 0}
        onBack={goBack}
        menu={(close) => (
          <>
            {canWrite && <button type="button" className={MENU_ROW} disabled={saving || blanks.length > 0} onClick={() => { close(); void submit(); }}><Check />{isNew ? "등록" : "저장"}</button>}
            <button type="button" className={MENU_ROW} disabled={isNew} onClick={() => { close(); printDoc(); }}><Printer />인쇄</button>
          </>
        )}
        actions={
          <>
            <Button variant="outline" size="icon" disabled={isNew} onClick={() => printDoc()} aria-label="TBM 인쇄" title={isNew ? "등록한 뒤에 인쇄할 수 있습니다" : "TBM 회의록 인쇄 (A4 세로)"}><Printer /></Button>
            {saveButton}
          </>
        }
      />

      {readOnly && <div className="no-print rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">잠긴 문서입니다. 내용은 볼 수 있지만 고치거나 서명할 수 없습니다.</div>}
      {!canRoutine && (
        <div className="no-print rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">
          관리자가 게스트의 상시평가 권한을 껐습니다(설정 → 게스트 권한). 내용은 볼 수 있지만 고치거나 서명할 수 없습니다.
        </div>
      )}

      <div className="no-print">
        {step === 1 && (
          <StepInfo draft={draft} patch={patch} canWrite={canWrite} lacks={lacks}>
            <Field label="작업평가 연결" note="고르면 팀과 작업내용이 채워집니다">
              <Select aria-label="작업평가 연결" className="w-full" disabled={!canWrite} value={draft.jobAssessmentId ?? ""} onChange={(e) => linkJob(e.target.value)}>
                <option value="">{sameDayJobs.length ? "연결 안 함" : "이 날짜에 등록된 작업평가가 없습니다"}</option>
                {(linked && !sameDayJobs.includes(linked) ? [...sameDayJobs, linked] : sameDayJobs).map((j) => (
                  <option key={j.id} value={j.id}>{j.date !== draft.date && `${j.date} `}{[j.mainCategory, j.subCategory].filter(Boolean).join(" · ")} — {j.content || "내용 없음"}</option>
                ))}
              </Select>
              {draft.jobAssessmentId && !linked && <p className="text-[13px] text-muted-foreground">연결한 작업평가가 삭제되었습니다.</p>}
            </Field>
          </StepInfo>
        )}

        {step === 2 && (
          <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr] lg:items-start">
            <section className={cn(CARD, "grid grid-cols-2 gap-2.5 lg:col-start-2 [&_label]:font-bold [&_label+div]:-top-2")}>
              <Field label="TBM 리더" need={lacks("TBM 리더")}>
                <Select aria-label="TBM 리더" className="w-full" disabled={!canWrite} value={draft.leaderName} onChange={(e) => setLeader(e.target.value)}>
                  <option value="">고르세요</option>
                  {(draft.leaderName && !supervisors.includes(draft.leaderName) ? [...supervisors, draft.leaderName] : supervisors).map((n) => <option key={n} value={n}>{n}</option>)}
                </Select>
              </Field>
              {/* 리더는 회의를 열며 바로 적는 사람이라 이 자리에서 서명한다. 참석자는 등록한 뒤 미리보기의 '서명하기'에서 받는다 */}
              <SignatureField label="리더 서명" signId={draft.leaderSign} who={draft.leaderName} onChange={(id) => patch({ leaderSign: id, leaderSignedAt: id ? Date.now() : undefined })} disabled={!canWrite || !draft.leaderName || !!leaderWhy} disabledText={!canWrite ? undefined : !draft.leaderName ? "리더를 먼저 고르세요" : "리더 본인만 서명할 수 있습니다"} />
            </section>
            <div className="space-y-3 lg:col-start-1 lg:row-span-2 lg:row-start-1">
              {lacks("참석자(1명 이상)") && canWrite && <p className="flex items-center gap-2 text-sm"><Need />참석자를 1명 이상 고르세요.</p>}
              <StaffPicker staff={staff} teamOf={teamOf} picked={internalNames} leader={draft.leaderName} disabled={!canWrite} onToggle={toggleStaff} onAll={selectAllStaff} onNone={deselectAllStaff} />
            </div>
            <section className={cn(CARD, "space-y-2 lg:col-start-2")}>
              <div className="flex items-center">
                <h2 className="text-base font-bold">외부업체 참석자{external.length > 0 && ` ${external.length}명`}</h2>
                {canWrite && <button type="button" className={LINK} onClick={() => setDraft((d) => ({ ...d, participants: [...d.participants, emptyTbmParticipant(true)] }))}>추가</button>}
              </div>
              {!external.length && !gone.length && <p className="text-[13px] text-muted-foreground">용역업체 직원이 참석하면 추가합니다.</p>}
              {[...external, ...gone].map((p) => (
                <div key={p.id} className="flex items-center gap-1">
                  {p.external ? <Input aria-label="외부업체 참석자 성명" disabled={!canWrite} value={p.name} onChange={(e) => patchParticipant(p.id, { name: e.target.value })} placeholder="성명" /> : <span className="min-w-0 flex-1 truncate text-[15px]">{p.name} <span className="text-[13px] text-muted-foreground">직원 명단에 없음</span></span>}
                  {canWrite && <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" aria-label={`${p.name || "참석자"} 삭제`} onClick={() => removeParticipant(p)}><Trash2 /></Button>}
                </div>
              ))}
              {isNew && <p className="text-[13px] text-muted-foreground">참석자 서명은 등록한 뒤에 받습니다.</p>}
            </section>
          </div>
        )}

        {step === 3 &&
          (wide ? (
            <div className="space-y-4">
              {riskPicker}
              <div className="grid grid-cols-3 items-start gap-4">{picked.map((r) => riskCard(r))}</div>
            </div>
          ) : current ? (
            <div className="space-y-3">
              <StepRail label="위험요인" current={current.key} onOpen={setRiskKey} items={picked.map((r) => ({ id: r.key, name: r.label, bad: !hasMeasureFor(draft, r.key) }))}>
                {canWrite && <button type="button" onClick={() => setRiskKey("")} aria-label="위험요인 추가" title="위험요인 추가" className={RAIL_ADD}><Plus className="size-5" /></button>}
              </StepRail>
              {riskCard(current, at + 1)}
            </div>
          ) : (
            riskPicker
          ))}

        {step === 4 && <StepCheck draft={draft} patch={patch} canWrite={canWrite} isNew={!!isNew} blanks={blanks} picked={picked} onJump={jump} onSheet={() => setSheetOpen(true)} />}
      </div>

      <WriteFoot>
        {step > 1 && <Button variant="outline" onClick={prev}>이전</Button>}
        {step === 4 && <Button variant="outline" className="md:hidden" onClick={() => setSheetOpen(true)}>서식 보기</Button>}
        {step < 4 ? (
          <Button className="min-w-0 max-md:flex-1" variant={wide ? "outline" : "default"} onClick={next}><span className="truncate">다음 · {nextRisk?.label ?? STEPS[step]}</span></Button>
        ) : (
          canWrite && <div className="flex max-md:flex-1 max-md:[&>button]:flex-1 md:hidden">{saveButton}</div>
        )}
      </WriteFoot>

      {sheetOpen && <SheetView title={title} zoom={phone ? 0.45 : 1} onClose={() => setSheetOpen(false)}><TbmContinuousSheet tbm={draft} /></SheetView>}

      <TbmSheet tbm={draft} />
    </div>
  );
}

/* ── 1단계: 작업 정보 ───────────────────────────────────── */
function StepInfo({ draft, patch, canWrite, lacks, children }: { draft: Tbm; patch: (p: Partial<Tbm>) => void; canWrite: boolean; lacks: (label: string) => boolean; children: React.ReactNode }) {
  const { settings } = useStore();
  const off = !canWrite;
  /** 그 팀에 등록해 둔 되풀이 작업명 — 팀을 고르기 전에는 비어 있다. 목록에서 빠졌어도 고른 것은 보인다 */
  const names = [...new Set([...workNamesOf(settings, draft.team), ...draft.workNames])];
  const places = [...new Set([...settings.processes, ...(draft.location ? [draft.location] : []), "기타"])];
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:grid-rows-[auto_1fr] lg:items-start">
      <section className={cn(CARD, "lg:col-start-2")}>{children}</section>
      <section className={cn(CARD, "space-y-4 lg:col-start-1 lg:row-span-2 lg:row-start-1")}>
        <Field label="팀" need={lacks("팀")}>
          <div className="flex gap-1.5">
            {/* 팀을 바꾸면 앞 팀에서 고른 작업명은 뜻이 달라지므로 비운다 */}
            {JOB_TEAMS.map((t) => <button key={t} type="button" disabled={off} aria-pressed={draft.team === t} onClick={() => draft.team !== t && patch({ team: t, workNames: [] })} className={cn(chip(draft.team === t), "min-w-0 flex-1 px-0 md:min-h-10")}>{t}</button>)}
          </div>
        </Field>
        <Field label="작업내용" need={lacks("작업내용")} note={draft.team ? undefined : "팀을 고르면 그 팀의 작업명이 나옵니다"}>
          {/* 자주 하는 작업은 설정(팀별 작업명)에 등록해 두고 여기서 골라 쓴다 */}
          {names.length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {names.map((n) => { const on = draft.workNames.includes(n); return <button key={n} type="button" disabled={off} aria-pressed={on} onClick={() => patch({ workNames: toggleIn(draft.workNames, n) })} className={cn(chip(on), "max-w-full")}>{on && <Check className="size-4 shrink-0" />}<span className="truncate">{n}</span></button>; })}
            </div>
          )}
          <Textarea rows={1} className="min-h-11 md:min-h-10 md:py-2" aria-label="작업내용 직접 입력" disabled={off} value={draft.workDescription} onChange={(e) => patch({ workDescription: e.target.value })} placeholder="목록에 없으면 직접 입력" />
        </Field>
        <Field label="작업유형" need={lacks("작업유형")}>
          <div className="flex flex-wrap gap-1.5">
            {TBM_WORK_TYPES.map((t) => { const on = draft.workTypes.includes(t); return <button key={t} type="button" disabled={off} aria-pressed={on} onClick={() => patch({ workTypes: toggleIn(draft.workTypes, t) })} className={chip(on)}>{on && <Check className="size-4" />}{t}</button>; })}
          </div>
        </Field>
      </section>
      <section className={cn(CARD, "space-y-4 lg:col-start-2")}>
        <div className="grid grid-cols-2 gap-2.5">
          <Field label="일자" need={lacks("TBM 일자")}><Input type="date" aria-label="TBM 일자" className="max-md:px-2" disabled={off} value={draft.date} onChange={(e) => patch({ date: e.target.value })} /></Field>
          <Field label="시각" need={lacks("시각")}><Input type="time" aria-label="시각" className="max-md:px-2" disabled={off} value={draft.time} onChange={(e) => patch({ time: e.target.value })} /></Field>
        </div>
        <Field label="장소" need={lacks("장소") || lacks("장소 직접 입력")}>
          <Select aria-label="TBM 장소" className="w-full" disabled={off} value={draft.location} onChange={(e) => patch({ location: e.target.value })}>
            <option value="">고르세요</option>
            {places.map((n) => <option key={n} value={n}>{n}</option>)}
          </Select>
          {draft.location === "기타" && <Input aria-label="장소 직접 입력" disabled={off} value={draft.otherLocation} onChange={(e) => patch({ otherLocation: e.target.value })} placeholder="예: 정문 앞 야적장" />}
        </Field>
        <div className="space-y-1">
          {([["작업날짜와 동일", "sameWorkDate"], ["위험성평가 및 교육 실시", "riskAssessmentDone"]] as const).map(([label, key]) => (
            <div key={key} className="flex min-h-11 items-center gap-3">
              <span className="min-w-0 flex-1 text-sm font-bold">{label}</span>
              <Toggle label={label} on={draft[key]} disabled={off} onChange={(on) => patch({ [key]: on })} />
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}

/* ── 3단계: 위험요인 하나와 그 대책 ─────────────────────── */
function RiskCard({ risk: r, no, draft, patch, canWrite, need, onRemove }: { risk: TbmRisk; no?: number; draft: Tbm; patch: (p: Partial<Tbm>) => void; canWrite: boolean; need: boolean; onRemove: () => void }) {
  const text = draft.customMeasures[r.key] ?? "";
  const [free, setFree] = React.useState(false);
  const count = r.measures.filter((_, i) => draft.measures.includes(measureValue(r.key, i))).length + text.split("\n").filter((x) => x.trim()).length;
  return (
    <section aria-label={r.label} className={cn(CARD, "space-y-2")}>
      <div className="flex min-h-9 items-center gap-2">
        <h2 className="min-w-0 text-base font-bold break-keep">{no && `${no}. `}{r.label}</h2>
        {need ? <Need /> : <span className="shrink-0 text-sm font-bold text-accent-foreground">{count}개</span>}
        {canWrite && (
          <div className="ml-auto">
            <Popup label={`${r.label} 메뉴`} className="w-48" triggerClassName="grid size-11 place-content-center rounded-xl hover:bg-muted md:size-9" trigger={<Ellipsis className="size-5" />}>
              {(close) => <button type="button" className={cn(MENU_ROW, "text-destructive")} onClick={() => { close(); onRemove(); }}>위험요인 삭제</button>}
            </Popup>
          </div>
        )}
      </div>
      <div>
        {r.measures.map((m, i) => {
          const value = measureValue(r.key, i);
          return <CheckLine key={value} disabled={!canWrite} checked={draft.measures.includes(value)} onChange={() => patch({ measures: toggleIn(draft.measures, value) })}>{m}</CheckLine>;
        })}
      </div>
      {/* 후보에 없는 대책 — 한 줄에 하나씩, 인쇄물에도 줄마다 한 항목으로 나온다 */}
      {free || text || !r.measures.length ? (
        <Textarea rows={2} className="min-h-16" autoFocus={free} aria-label={`${r.label} 직접 적을 대책`} disabled={!canWrite} placeholder="직접 적을 대책 (한 줄에 하나씩)" value={text} onChange={(e) => { setFree(true); patch({ customMeasures: { ...draft.customMeasures, [r.key]: e.target.value } }); }} />
      ) : (
        canWrite && <button type="button" className={cn(LINK, "my-0 ml-0 text-foreground max-md:min-h-11")} onClick={() => setFree(true)}><Plus className="size-4" />직접 입력</button>
      )}
    </section>
  );
}

/* ── 4단계: 확인 ────────────────────────────────────────── */
function StepCheck({ draft, patch, canWrite, isNew, blanks, picked, onJump, onSheet }: { draft: Tbm; patch: (p: Partial<Tbm>) => void; canWrite: boolean; isNew: boolean; blanks: Blank[]; picked: TbmRisk[]; onJump: (b: Blank) => void; onSheet: () => void }) {
  const odd = TBM_PMIS_ITEMS.filter((x) => draft.pmis[x.key] === x.second).length;
  const measures = draft.measures.length + Object.values(draft.customMeasures).flatMap((t) => t.split("\n")).filter((x) => x.trim()).length;
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)] lg:items-start">
      <div className="space-y-3">
        {blanks.length > 0 ? (
          <section className={cn(CARD, "space-y-3 border-[#f0b429] bg-[#fffbef]")}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#7a4b00]"><TriangleAlert className="size-[18px]" />채워야 {isNew ? "등록" : "저장"}됩니다 {blanks.length}개</h2>
            <ul className="space-y-1.5">{blanks.map((b) => <li key={b.risk ?? b.label}><BlankLine label={b.label} onClick={() => onJump(b)} /></li>)}</ul>
          </section>
        ) : (
          <p className={cn(CARD, "flex items-center gap-2 font-bold text-accent-foreground")}><Check className="size-5" />빈칸이 없습니다</p>
        )}
        <section className={cn(CARD, "space-y-3")}>
          <Totals items={[{ name: "위험요인", value: `${picked.length}개` }, { name: "안전대책", value: `${measures}개` }, { name: "참석자", value: `${draft.participants.filter((p) => p.name.trim()).length}명` }]} />
          <Button variant="outline" className="w-full max-md:hidden" onClick={onSheet}>서식 보기</Button>
        </section>
      </div>
      <section className={cn(CARD, "space-y-4")}>
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-base font-bold">작업자 PMIS 확인</h2>
          <span className={cn("text-sm font-bold", odd ? "text-[#a91f1f]" : "text-accent-foreground")}>{odd ? `이상 ${odd}건` : "모두 이상 없음"}</span>
        </div>
        <div className="grid gap-x-8 gap-y-3 md:grid-cols-2">
          {TBM_PMIS_GROUPS.map((g) => (
            <div key={g.title} className="space-y-1.5">
              <h3 className="text-[13px] font-bold text-muted-foreground">{g.korean}</h3>
              {g.items.map((item) => (
                <div key={item.key} role="group" aria-label={item.label} className="flex items-center gap-1">
                  <span className="min-w-0 flex-1 text-[15px] leading-snug break-keep md:text-sm">{item.label}</span>
                  {[item.first, item.second].map((x) => {
                    const on = draft.pmis[item.key] === x;
                    return <button key={x} type="button" aria-pressed={on} disabled={!canWrite} onClick={() => patch({ pmis: { ...draft.pmis, [item.key]: x } })} className={cn(chip(on), "w-11 shrink-0 px-0", on && x === item.second && "border-[#d92d20] bg-[#fde8e8] text-[#b42318]")}>{x}</button>;
                  })}
                </div>
              ))}
            </div>
          ))}
        </div>
        <Field label="퇴거조치자"><Input aria-label="퇴거조치자" disabled={!canWrite} value={draft.removalPerson} onChange={(e) => patch({ removalPerson: e.target.value })} placeholder="없으면 비워 둡니다" /></Field>
      </section>
    </div>
  );
}
