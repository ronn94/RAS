/**
 * 작업 위험성평가 작성(2026-12-25 새 짜임) — 작업 정보 → 참여자 → 위험성평가 → 확인 4단계.
 *
 * 위험성평가는 작업순서 하나씩 쓴다. 휴대폰·태블릿은 위험 → 점수 → 대책을 한 화면씩,
 * 넓은 PC(useSplit)는 셋을 나란히 둔다. 강도·빈도는 위험도 표에서 한 번에 고른다.
 *
 * 점수 축은 정기평가와 같다(피해강도 = 중대성 1~4, 사고빈도 = 가능성 1~5). 그래서
 * riskOf와 설정의 고위험군 기준점을 그대로 쓰고, 기준점 이상이면 '허용 불가능'으로 본다.
 *
 * 서명은 실시서·공람표와 같은 규칙이다 — 본문 저장과 따로 전용 경로로 즉시 남긴다.
 */
import * as React from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronDown,
  ChevronRight,
  Ellipsis,
  Eraser,
  FileDown,
  Lock,
  PenLine,
  Plus,
  Printer,
  Trash2,
  TriangleAlert,
} from "lucide-react";
import { Button, Checkbox, Dialog, DialogFooter, DialogHeader, DialogTitle, Input, Select, Textarea } from "@/components/ui";
import { ApproverSelect } from "@/components/approver";
import { SignatureCanvas, signatureDataUrl } from "@/components/signature";
import { usePhotoUrl } from "@/components/photo";
import { Popup } from "@/components/shell";
import { JobAssessmentContinuousSheet, JobAssessmentSheet } from "@/print/JobAssessmentSheet";
import {
  emptyJobParticipant,
  emptyJobRow,
  FINISH_ITEMS,
  FREQUENCY_GUIDE,
  JOB_EVAL_TYPES,
  JOB_TEAMS,
  JRA_FREQUENCY,
  JRA_INTENSITY,
  JRA_PROBABILITY,
  jraLabel,
  PPE_ITEMS,
  PRE_JOB_ITEMS,
  SEVERITY_GUIDE,
  scoredRows,
  signedParticipants,
  type JobAssessment,
  type JobParticipant,
  type JobRow,
} from "@/lib/jobAssessment";
import { actionsForCode, allTypes, codeLabel } from "@/lib/settings";
import { riskBadgeClass, riskOf } from "@/lib/risk";
import { cn, scrollPageTop } from "@/lib/utils";
import { Segment, useDetailHead, useSplit } from "@/components/pageHead";
import { useStore } from "@/store";

const STEPS = ["작업 정보", "참여자", "위험성평가", "확인"] as const;
const PARTS = ["위험", "점수", "대책"] as const;
type Part = 0 | 1 | 2;

/** 빈칸 — must는 채워야 저장되는 것, 나머지는 알려만 준다. 누르면 그 자리로 간다 */
type Blank = { label: string; step: number; must?: boolean; rowId?: string; part?: Part };

/** 담당자가 꼭 있어야 하는 행 — '작업 완료'(마무리) 행, 또는 조치 후 강도·빈도를 하나라도 적은 일반 행 */
const needsOwner = (r: JobRow) => r.kind === "finish" || r.s2 !== null || r.p2 !== null;

function findBlanks(d: JobAssessment, threshold: number): Blank[] {
  const out: Blank[] = [];
  const top = (bad: boolean, label: string) => bad && out.push({ label, step: 1, must: true });
  top(!d.content, "작업내용");
  top(!d.mainCategory, "대분류");
  top(!d.subCategory.trim(), "중분류");
  top(!d.detailCategory.trim(), "세분류");
  top(!d.date, "평가일자");
  top(!d.team, "팀");
  top(!d.evaluator, "평가자");
  top(!d.approvedBy.trim(), "승인자");
  top(d.jraI === null, "JRA 강도");
  top(d.jraF === null, "JRA 빈도");
  top(d.jraP === null, "JRA 가능성");
  if (!d.rows.some((r) => r.kind === "finish")) out.push({ label: "작업 종료 항목", step: 3, must: true });
  d.rows.forEach((r, i) => {
    const add = (bad: boolean, label: string, part: Part, must = false) => bad && out.push({ label: `${r.kind === "finish" ? "작업 종료" : `${i + 1}번 순서`} ${label}`, step: 3, must, rowId: r.id, part });
    if (r.kind === "normal") {
      add(!r.stepName.trim(), "작업순서", 0);
      add(!r.hazardCode, "위험분류", 0);
      add(!r.factor.trim(), "위험요인", 0);
      add(r.actions.length + r.customActions.filter(Boolean).length === 0, "현재 조치사항", 1);
      add(r.s === null || r.p === null, "위험도", 1);
      const risk = riskOf(r.p, r.s);
      add(risk !== null && risk >= threshold && !r.measure.trim(), "감소대책", 2, true);
    }
    add(!r.owner.trim() && needsOwner(r), "담당자", 2, true);
  });
  return out;
}

/** 다른 행·문서로 베낄 때는 서명을 가져가지 않는다 — 서명은 그 문서의 그 행에만 유효하다 */
const copyRow = (r: JobRow): JobRow => ({ ...r, id: crypto.randomUUID(), ownerSign: undefined, ownerSignedAt: undefined });
const toggleIn = (list: string[], value: string) => (list.includes(value) ? list.filter((x) => x !== value) : [...list, value]);

export function JobAssessmentDetail({
  job,
  isNew,
  onDone,
}: {
  job: JobAssessment;
  isNew?: boolean;
  onDone: (saved: boolean) => void;
}) {
  const { saveJobAssessment, signJobAssessment, settings, identity, canJobAssessment, jobAssessments } = useStore();
  useDetailHead();
  const wide = useSplit();
  const [draft, setDraft] = React.useState<JobAssessment>(job);
  const [step, setStep] = React.useState(1);
  /** 위험성평가에서 쓰고 있는 작업순서와, 좁은 화면에서 보고 있는 칸(위험·점수·대책) */
  const [rowId, setRowId] = React.useState(job.rows[0]?.id ?? "");
  const [part, setPart] = React.useState<Part>(0);
  const [saving, setSaving] = React.useState(false);
  const [signTarget, setSignTarget] = React.useState<JobParticipant | null>(null);
  const [loadOpen, setLoadOpen] = React.useState(false);
  const [loadQuery, setLoadQuery] = React.useState("");
  const [sheetOpen, setSheetOpen] = React.useState(false);

  const isAdmin = identity.role === "admin";
  const readOnly = !!draft.locked && !isAdmin;
  const canWrite = canJobAssessment && !readOnly;
  /** 서명도 같은 권한(jobAssessment)을 본다 — 서버의 서명 전용 경로도 이 권한을 요구한다.
      다만 아직 등록되지 않은 문서에는 서명할 수 없다(서버에 참여자가 없다) */
  const canSign = canJobAssessment && !isNew && !readOnly;
  const threshold = settings.risk.threshold;
  const blanks = findBlanks(draft, threshold);
  const must = blanks.filter((b) => b.must);

  const patch = (p: Partial<JobAssessment>) => setDraft((d) => ({ ...d, ...p }));
  const patchRow = (id: string, p: Partial<JobRow>) => setDraft((d) => ({ ...d, rows: d.rows.map((r) => (r.id === id ? { ...r, ...p } : r)) }));

  /** 이전에 등록된 문서의 분류·작업전준비·세부내역 행을 그대로 가져와 새 문서의 출발점으로 삼는다.
   * 참여자·평가일자처럼 이 문서만의 값은 건드리지 않는다 */
  const loadFrom = (src: JobAssessment) => {
    const rows = src.rows.map(copyRow);
    setDraft((d) => ({
      ...d,
      mainCategory: src.mainCategory,
      subCategory: src.subCategory,
      detailCategory: src.detailCategory,
      content: src.content,
      evalType: src.evalType,
      jraI: src.jraI,
      jraF: src.jraF,
      jraP: src.jraP,
      preJobs: [...src.preJobs],
      rows,
    }));
    setRowId(rows[0]?.id ?? "");
    setPart(0);
    setLoadOpen(false);
    setLoadQuery("");
  };

  const loadQ = loadQuery.trim().toLowerCase();
  const loadCandidates = jobAssessments
    .filter((v) => v.id !== draft.id)
    .filter((v) =>
      !loadQ
        ? true
        : [v.mainCategory, v.subCategory, v.detailCategory, v.content, v.evaluator].some((t) =>
            (t || "").toLowerCase().includes(loadQ),
          ),
    )
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));

  const submit = async () => {
    if (must.length) return;
    setSaving(true);
    try {
      await saveJobAssessment(draft);
      onDone(true);
    } finally {
      setSaving(false);
    }
  };

  const goBack = () => {
    const touched = JSON.stringify(draft) !== JSON.stringify(job);
    if (touched && !confirm("작성 중인 내용이 저장되지 않습니다. 나갈까요?")) return;
    onDone(false);
  };

  /* ── 작업순서 ──────────────────────────────────────────── */
  const idx = Math.max(0, draft.rows.findIndex((r) => r.id === rowId));
  const row = draft.rows[idx] as JobRow | undefined;
  const openRow = (id: string, p: Part = 0) => {
    setRowId(id);
    setPart(p);
  };
  /** 새 순서는 '작업 종료' 바로 앞에 넣는다 */
  const addRow = (kind: JobRow["kind"]) => {
    const r = emptyJobRow(kind);
    const rows = [...draft.rows];
    const at = kind === "normal" && rows.at(-1)?.kind === "finish" ? rows.length - 1 : rows.length;
    rows.splice(at, 0, r);
    patch({ rows });
    openRow(r.id);
  };
  const duplicateRow = (r: JobRow) => {
    const copy = copyRow(r);
    const rows = [...draft.rows];
    rows.splice(rows.indexOf(r) + 1, 0, copy);
    patch({ rows });
    openRow(copy.id);
  };
  const moveRow = (dir: -1 | 1) => {
    const rows = [...draft.rows];
    const j = idx + dir;
    if (j < 0 || j >= rows.length) return;
    [rows[idx], rows[j]] = [rows[j], rows[idx]];
    patch({ rows });
  };
  const removeRow = (r: JobRow) => {
    const filled = r.stepName.trim() && r.kind === "normal";
    if ((filled || r.ownerSign) && !confirm(`'${r.stepName}'을(를) 지울까요?${r.ownerSign ? " 받아 둔 담당자 서명도 함께 지워집니다." : ""}`)) return;
    const rows = draft.rows.filter((x) => x.id !== r.id);
    patch({ rows });
    openRow(rows[Math.min(idx, rows.length - 1)]?.id ?? "");
  };

  /* ── 앞뒤로 가기 — 위험성평가 안에서는 칸 → 순서 → 다음 단계 차례로 ── */
  const paged = !wide && row?.kind === "normal";
  const nextRow = draft.rows[idx + 1];
  const nextLabel =
    step === 3
      ? paged && part < 2
        ? PARTS[part + 1]
        : nextRow
          ? nextRow.kind === "finish" ? "작업 종료" : `${idx + 2}번 순서`
          : STEPS[3]
      : STEPS[step];
  const next = () => {
    if (step === 3 && paged && part < 2) setPart((part + 1) as Part);
    else if (step === 3 && nextRow) openRow(nextRow.id);
    else setStep((s) => Math.min(4, s + 1));
  };
  const prev = () => {
    const before = draft.rows[idx - 1];
    if (step === 3 && paged && part > 0) setPart((part - 1) as Part);
    else if (step === 3 && before) openRow(before.id, wide || before.kind === "finish" ? 0 : 2);
    else setStep((s) => Math.max(1, s - 1));
  };
  const jump = (b: Blank) => {
    setStep(b.step);
    if (b.rowId) openRow(b.rowId, b.part);
  };
  // 화면이 바뀌면 맨 위부터 보인다
  React.useEffect(() => { scrollPageTop(); }, [step, rowId, part]);

  /* ── 참여자 ────────────────────────────────────────────── */
  // 소속(설정 → 직원 명단 → 소속) 순서 → 이름 순서. 소속이 없는 사람은 맨 뒤
  const teamOf = (n: string) => settings.staffTeams?.[n] ?? "";
  const teamRank = (n: string) => { const t = teamOf(n); const i = (JOB_TEAMS as readonly string[]).indexOf(t); return t ? (i < 0 ? 50 : i) : 99; };
  const staff = [...settings.staff].sort((a, b) => teamRank(a) - teamRank(b) || a.localeCompare(b, "ko"));
  const internalNames = new Set(draft.participants.filter((p) => !p.external).map((p) => p.name.trim()));

  const toggleStaff = (name: string) =>
    setDraft((d) => {
      const found = d.participants.find((p) => !p.external && p.name.trim() === name);
      if (!found) return { ...d, participants: [...d.participants, emptyJobParticipant(false, name)] };
      if (found.sign && !confirm(`${name} 님은 이미 서명했습니다. 명단에서 빼면 서명도 지워집니다. 계속할까요?`)) {
        return d;
      }
      return { ...d, participants: d.participants.filter((p) => p.id !== found.id) };
    });

  /** '전체 선택'은 아직 안 담긴 직원만 채워 넣고, '전체 해제'는 서명 받은 사람이 있으면 물어본다 */
  const selectAllStaff = () =>
    setDraft((d) => {
      const already = new Set(d.participants.filter((p) => !p.external).map((p) => p.name.trim()));
      const added = staff.filter((n) => !already.has(n)).map((n) => emptyJobParticipant(false, n));
      return added.length ? { ...d, participants: [...d.participants, ...added] } : d;
    });

  const deselectAllStaff = () =>
    setDraft((d) => {
      const internalStaff = d.participants.filter((p) => !p.external && staff.includes(p.name.trim()));
      const signedCount = internalStaff.filter((p) => p.sign).length;
      if (signedCount > 0 && !confirm(`이미 서명한 내부 참여자 ${signedCount}명도 함께 빠집니다. 계속할까요?`)) {
        return d;
      }
      const removeIds = new Set(internalStaff.map((p) => p.id));
      return { ...d, participants: d.participants.filter((p) => !removeIds.has(p.id)) };
    });

  const patchParticipant = (id: string, p: Partial<JobParticipant>) =>
    setDraft((d) => ({ ...d, participants: d.participants.map((x) => (x.id === id ? { ...x, ...p } : x)) }));

  /** 서명은 즉시 서버에 남기고 돌아온 문서로 화면 사본도 맞춘다 */
  const applySign = async (participantId: string, image: string | null) => {
    const next = await signJobAssessment(draft.id, participantId, image);
    setDraft((d) => ({ ...d, participants: next.participants, updatedAt: next.updatedAt }));
  };

  /** 담당자 후보 — 이 작업의 참여자 */
  const people = [...new Set([draft.evaluator, ...draft.participants.filter((p) => !p.undecided).map((p) => p.name)].map((n) => n.trim()).filter(Boolean))];

  const title = draft.content || (isNew ? "새 작업 위험성평가" : "작업 위험성평가");
  const saveButton = canWrite && (
    <Button disabled={saving || must.length > 0} title={must.length ? `${must.map((b) => b.label).join(", ")}을(를) 채워야 합니다` : undefined} onClick={() => void submit()}>
      {saving ? "저장 중…" : isNew ? "등록" : "저장"}
    </Button>
  );
  const stepDone = (n: number) => !blanks.some((b) => b.step === n) && (n !== 2 || draft.participants.length > 0) && n !== 4;
  const menuRow = "flex h-11 w-full items-center gap-3 rounded-lg px-3 text-left text-[15px] font-medium hover:bg-muted disabled:opacity-45 [&_svg]:size-5";

  return (
    <div className="space-y-4" data-write="">
      {/* 휴대폰 머리 — 상단바 대신 작업 이름과 단계만 */}
      <div className="no-print sticky top-0 z-30 -mx-4 -mt-4 border-b bg-background md:hidden">
        <div className="flex h-[52px] items-center pr-1.5 pl-1">
          <button type="button" className="grid size-11 place-content-center" onClick={goBack} aria-label="목록으로"><ArrowLeft className="size-[22px]" /></button>
          <h1 className="min-w-0 flex-1 truncate text-[17px] font-bold">{title}</h1>
          <Popup label="더보기" className="w-52" triggerClassName="grid size-11 place-content-center rounded-[10px]" trigger={<Ellipsis className="size-5" />}>
            {(close) => (
              <>
                {canWrite && <button type="button" className={menuRow} disabled={saving || must.length > 0} onClick={() => { close(); void submit(); }}><Check />{isNew ? "등록" : "저장"}</button>}
                {isNew && canWrite && <button type="button" className={menuRow} onClick={() => { close(); setLoadOpen(true); }}><FileDown />불러오기</button>}
                <button type="button" className={menuRow} disabled={isNew} onClick={() => { close(); window.print(); }}><Printer />인쇄</button>
              </>
            )}
          </Popup>
        </div>
        <div role="group" aria-label="작성 단계" className="flex gap-1.5 px-3 pb-2">
          {STEPS.map((s, i) => (
            <button key={s} type="button" aria-current={step === i + 1 ? "step" : undefined} onClick={() => setStep(i + 1)} className={cn("h-9 flex-1 border-b-4 text-[13px] whitespace-nowrap", step === i + 1 ? "border-ink font-extrabold" : stepDone(i + 1) ? "border-[#00a875] font-medium text-accent-foreground" : "border-border font-medium text-muted-foreground")}>
              {s}
            </button>
          ))}
        </div>
      </div>

      {/* PC 머리 */}
      <div className="no-print hidden flex-wrap items-center gap-x-3 gap-y-2 md:flex">
        <Button variant="ghost" size="icon" className="-ml-2" onClick={goBack} aria-label="목록으로"><ArrowLeft className="size-5" /></Button>
        <h1 className="max-w-[26rem] min-w-0 truncate text-xl font-extrabold" title={title}>{title}</h1>
        <div role="group" aria-label="작성 단계" className="flex rounded-xl bg-[#e3e8ea] p-1">
          {STEPS.map((s, i) => (
            <button key={s} type="button" aria-current={step === i + 1 ? "step" : undefined} onClick={() => setStep(i + 1)} className={cn("flex h-9 items-center gap-1.5 rounded-[9px] px-3.5 text-sm whitespace-nowrap", step === i + 1 ? "bg-background font-bold" : "font-medium text-muted-foreground hover:text-foreground")}>
              {stepDone(i + 1) && <Check className="size-4 text-accent-foreground" aria-label="다 채움" />}
              {s}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-2">
          {canWrite && blanks.length > 0 && step !== 4 && (
            <button type="button" onClick={() => setStep(4)} className="rounded-full bg-[#fff0c7] px-3 py-1.5 text-[13px] font-bold text-[#7a4b00] hover:bg-[#ffe7a6]">빈칸 {blanks.length}개</button>
          )}
          {isNew && canWrite && <Button variant="outline" onClick={() => setLoadOpen(true)}><FileDown />불러오기</Button>}
          <Button variant="outline" size="icon" disabled={isNew} onClick={() => window.print()} aria-label="작업평가 인쇄" title={isNew ? "등록한 뒤에 인쇄할 수 있습니다" : "작업 위험성평가 인쇄 (A4 가로)"}><Printer /></Button>
          {saveButton}
        </div>
      </div>

      {readOnly && (
        <div className="no-print flex items-center gap-2 rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">
          <Lock className="size-3.5 shrink-0" />
          잠긴 문서입니다. 승인 서명까지 받으면 저절로 잠깁니다. 내용은 볼 수 있지만 고치거나 서명할 수 없습니다.
        </div>
      )}
      {!canJobAssessment && !readOnly && (
        <div className="no-print rounded-2xl bg-muted px-4 py-2.5 text-sm text-muted-foreground">
          관리자가 게스트의 작업평가 권한을 껐습니다(설정 → 게스트 권한). 내용은 볼 수 있지만 고치거나 서명할 수 없습니다.
        </div>
      )}

      <div className="no-print">
        {step === 1 && <StepInfo draft={draft} patch={patch} canWrite={canWrite} processes={settings.processes} staff={staff} onLoad={isNew && canWrite ? () => setLoadOpen(true) : undefined} />}
        {step === 2 && (
          <StepPeople
            draft={draft}
            patch={patch}
            canWrite={canWrite}
            canSign={canSign}
            isNew={!!isNew}
            staff={staff}
            teamOf={teamOf}
            internalNames={internalNames}
            toggleStaff={toggleStaff}
            selectAllStaff={selectAllStaff}
            deselectAllStaff={deselectAllStaff}
            patchParticipant={patchParticipant}
            onSign={setSignTarget}
            onClearSign={(id) => void applySign(id, null)}
          />
        )}
        {step === 3 && (
          <div className="space-y-3">
            <Rail rows={draft.rows} current={row?.id} blanks={blanks} canWrite={canWrite} onOpen={(id) => openRow(id)} onAdd={addRow} />
            {row ? (
              <RowEditor
                key={row.id}
                row={row}
                no={idx + 1}
                before={draft.rows.slice(0, idx).filter((r) => r.kind === "normal").at(-1)}
                part={wide ? null : part}
                onPart={setPart}
                canWrite={canWrite}
                threshold={threshold}
                people={people}
                staff={staff}
                patch={(p) => patchRow(row.id, p)}
                menu={canWrite && (
                  <Popup label="작업순서 메뉴" className="w-48" triggerClassName="grid size-11 place-content-center rounded-xl hover:bg-muted md:size-9" trigger={<Ellipsis className="size-5" />}>
                    {(close) => (
                      <>
                        <button type="button" className={menuRow} disabled={idx === 0} onClick={() => { close(); moveRow(-1); }}>앞으로 옮기기</button>
                        <button type="button" className={menuRow} disabled={idx === draft.rows.length - 1} onClick={() => { close(); moveRow(1); }}>뒤로 옮기기</button>
                        {row.kind === "normal" && <button type="button" className={menuRow} onClick={() => { close(); duplicateRow(row); }}>복제</button>}
                        <button type="button" className={cn(menuRow, "text-destructive")} onClick={() => { close(); removeRow(row); }}>삭제</button>
                      </>
                    )}
                  </Popup>
                )}
              />
            ) : (
              <p className="rounded-2xl border bg-card py-12 text-center text-sm text-muted-foreground">작업순서가 없습니다.</p>
            )}
          </div>
        )}
        {step === 4 && <StepCheck draft={draft} patch={patch} patchRow={patchRow} canWrite={canWrite} threshold={threshold} blanks={blanks} people={people} staff={staff} onJump={jump} onSheet={() => setSheetOpen(true)} />}
      </div>

      {/* 아래 버튼 — 휴대폰은 화면 아래에 붙어 있다 */}
      <div className="no-print phone-bar flex gap-2 max-md:fixed max-md:inset-x-0 max-md:bottom-0 max-md:z-30 max-md:m-0! max-md:border-t max-md:bg-background max-md:px-3.5 max-md:pt-2.5 max-md:pb-[calc(10px+env(safe-area-inset-bottom))] md:justify-end">
        {step > 1 && <Button variant="outline" onClick={prev}>이전</Button>}
        {step === 4 && !wide && <Button variant="outline" onClick={() => setSheetOpen(true)}>서식 보기</Button>}
        {step < 4 ? (
          <Button className="max-md:flex-1" variant={wide ? "outline" : "default"} onClick={next}>다음 · {nextLabel}</Button>
        ) : (
          canWrite && <div className="flex max-md:flex-1 max-md:[&>button]:flex-1 md:hidden">{saveButton}</div>
        )}
      </div>

      <Dialog open={loadOpen} onClose={() => setLoadOpen(false)}>
        <DialogHeader>
          <DialogTitle>등록된 작업평가에서 불러오기</DialogTitle>
        </DialogHeader>
        <p className="text-sm text-muted-foreground">
          분류·작업 전 준비·위험성평가 세부내역을 그대로 가져옵니다. 참여자·평가일자는 그대로 둡니다.
        </p>
        <Input
          className="mt-2"
          placeholder="분류·내용·평가자 검색…"
          value={loadQuery}
          onChange={(e) => setLoadQuery(e.target.value)}
        />
        <div className="mt-2 max-h-80 space-y-1 overflow-auto">
          {loadCandidates.length === 0 ? (
            <p className="py-6 text-center text-sm text-muted-foreground">불러올 문서가 없습니다.</p>
          ) : (
            loadCandidates.map((v) => (
              <button
                key={v.id}
                type="button"
                onClick={() => loadFrom(v)}
                className="flex w-full flex-col gap-0.5 rounded-xl px-3 py-2 text-left text-sm hover:bg-muted"
              >
                <span className="font-medium">
                  {[v.mainCategory, v.subCategory, v.detailCategory].filter(Boolean).join(" · ") || "분류 미입력"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {v.date || "일자 미입력"} · {v.evaluator || "평가자 미입력"} · {v.content || "내용 없음"} · 행{" "}
                  {v.rows.length}개
                </span>
              </button>
            ))
          )}
        </div>
        <DialogFooter>
          <Button variant="outline" onClick={() => setLoadOpen(false)}>
            취소
          </Button>
        </DialogFooter>
      </Dialog>

      <SignDialog
        participant={signTarget}
        onClose={() => setSignTarget(null)}
        onSave={async (dataUrl) => {
          if (!signTarget) return;
          await applySign(signTarget.id, dataUrl);
          setSignTarget(null);
        }}
      />

      {sheetOpen && (
        <div role="dialog" aria-modal="true" aria-label="서식 보기" className="no-print fixed inset-0 z-50 m-0! flex flex-col bg-background">
          <div className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
            <b className="min-w-0 flex-1 truncate">{title}</b>
            <Button variant="outline" onClick={() => setSheetOpen(false)}>닫기</Button>
          </div>
          <div className="fit-stage min-h-0">
            <div style={{ zoom: wide ? 1.1 : 0.6 }}><JobAssessmentContinuousSheet job={draft} /></div>
          </div>
        </div>
      )}

      <JobAssessmentSheet job={draft} />
    </div>
  );
}

/* ── 함께 쓰는 조각 ─────────────────────────────────────── */
const CARD = "rounded-2xl border bg-card p-4 md:p-[18px]";
const LINK = "-my-1.5 ml-auto inline-flex min-h-9 items-center gap-1 text-sm font-bold whitespace-nowrap text-accent-foreground disabled:opacity-45";
const CHIP = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-xl border px-3 text-[15px] whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-60 md:min-h-9 md:text-sm";
const chip = (on: boolean) => cn(CHIP, on ? "border-[#00a875] bg-accent font-bold text-accent-foreground" : "border-field bg-background font-medium hover:bg-muted");

function Field({ label, note, action, children }: { label: string; note?: string; action?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div role="group" aria-label={label} className="min-w-0 space-y-1.5">
      <div className="flex items-center gap-2 text-sm leading-snug">
        <span className="shrink-0 font-bold">{label}</span>
        {note && <span className="min-w-0 text-[13px] text-muted-foreground">{note}</span>}
        {action}
      </div>
      {children}
    </div>
  );
}

/** 이름 고르기 — 명단에 없으면 직접 적는다 */
function NamePick({ label, value, options, others = [], disabled, required, onChange }: { label: string; value: string; options: string[]; others?: string[]; disabled?: boolean; required?: boolean; onChange: (v: string) => void }) {
  const [free, setFree] = React.useState(false);
  const rest = others.filter((n) => !options.includes(n));
  if (free)
    return (
      <div className="flex gap-2">
        <Input autoFocus aria-label={label} disabled={disabled} value={value} onChange={(e) => onChange(e.target.value)} placeholder="이름" />
        <Button variant="outline" onClick={() => setFree(false)}>명단</Button>
      </div>
    );
  return (
    <Select aria-label={label} className="w-full" data-req={required && !value.trim() ? "empty" : undefined} disabled={disabled} value={value} onChange={(e) => (e.target.value === "\u0000" ? setFree(true) : onChange(e.target.value))}>
      <option value="">고르세요</option>
      {value && !options.includes(value) && !rest.includes(value) && <option value={value}>{value}</option>}
      {options.map((n) => <option key={n} value={n}>{n}</option>)}
      {rest.length > 0 && (options.length ? <optgroup label="그 밖의 직원">{rest.map((n) => <option key={n} value={n}>{n}</option>)}</optgroup> : rest.map((n) => <option key={n} value={n}>{n}</option>))}
      <option value={"\u0000"}>직접 적기…</option>
    </Select>
  );
}

/** 점수 단추 — 고른 점수의 뜻을 이름 옆에 보여 준다. clearable이면 한 번 더 눌러 비운다 */
function ScoreButtons({ label, options, value, disabled, hint, required, clearable, onChange }: { label: string; options: readonly { value: number; label: string }[]; value: number | null; disabled?: boolean; hint?: string; required?: boolean; clearable?: boolean; onChange: (v: number | null) => void }) {
  const note = hint ?? options.find((o) => o.value === value)?.label.replace(/^-?\d점 · /, "").split(" — ")[0];
  return (
    <Field label={label} note={note}>
      <div className="flex gap-1.5 rounded-xl" data-req={required && value === null ? "empty" : undefined}>
        {options.map((o) => (
          <button
            key={o.value}
            type="button"
            disabled={disabled}
            aria-pressed={value === o.value}
            aria-label={`${label} ${o.label.includes("점 · ") ? o.label : `${o.value}점, ${o.label}`}`}
            title={o.label}
            onClick={() => onChange(clearable && value === o.value ? null : o.value)}
            className={cn("h-12 min-w-0 flex-1 rounded-xl border text-[17px] font-bold tabular-nums transition-colors disabled:cursor-not-allowed disabled:opacity-50 md:h-10 md:text-[15px]", value === o.value ? "border-ink bg-ink text-white" : "border-field bg-background hover:bg-muted")}
          >
            {o.value}
          </button>
        ))}
      </div>
    </Field>
  );
}

const SEV_SHORT = ["", "휴업 없음", "휴업 1개월 미만", "휴업 1개월 이상", "사망재해"];
const FREQ_SHORT = ["", "없음", "낮음", "있음", "높음", "매우 높음"];

/** 위험도 표 — 한 칸을 누르면 강도와 빈도가 함께 정해진다 */
function RiskGrid({ s, p, disabled, threshold, onPick }: { s: number | null; p: number | null; disabled?: boolean; threshold: number; onPick: (s: number, p: number) => void }) {
  const [guide, setGuide] = React.useState(false);
  const risk = riskOf(p, s);
  const sev = SEVERITY_GUIDE.find((x) => x.value === s)?.label;
  const freq = FREQUENCY_GUIDE.find((x) => x.value === p)?.label;
  return (
    <div role="group" aria-label="위험도" className="space-y-2.5">
      <div className="flex min-h-9 items-center gap-2">
        <span className="shrink-0 text-sm font-bold">위험도</span>
        <button type="button" aria-expanded={guide} onClick={() => setGuide(!guide)} className="mr-auto inline-flex min-h-9 shrink-0 items-center text-[13px] font-bold text-accent-foreground">기준 {guide ? "접기" : "보기"}<ChevronDown className={cn("size-4", guide && "rotate-180")} /></button>
        {risk !== null && <span className={cn("rounded-xl px-2 py-1 text-[15px] font-extrabold whitespace-nowrap", riskBadgeClass(risk))}>{risk}점 {risk >= threshold ? "허용 불가능" : "허용 가능"}</span>}
      </div>
      <div className="grid grid-cols-[64px_repeat(5,minmax(0,1fr))] items-center gap-[5px] rounded-xl" data-req={risk === null ? "empty" : undefined}>
        <span className="text-xs leading-tight text-muted-foreground">강도<br />＼ 빈도</span>
        {[1, 2, 3, 4, 5].map((n) => (
          <span key={n} className="self-start text-center text-xs leading-tight break-keep text-muted-foreground"><b className="block text-sm text-foreground">{n}</b>{FREQ_SHORT[n]}</span>
        ))}
        {[4, 3, 2, 1].map((a) => (
          <React.Fragment key={a}>
            <span className="text-xs leading-tight break-keep text-muted-foreground"><b className="mr-1 text-sm text-foreground">{a}</b>{SEV_SHORT[a]}</span>
            {[1, 2, 3, 4, 5].map((b) => (
              <button
                key={b}
                type="button"
                disabled={disabled}
                aria-pressed={s === a && p === b}
                aria-label={`강도 ${a} 빈도 ${b}, ${a * b}점`}
                onClick={() => onPick(a, b)}
                className={cn("h-11 rounded-[10px] text-base font-bold tabular-nums transition-[box-shadow] outline-none hover:ring-2 hover:ring-ink/40 focus-visible:ring-3 focus-visible:ring-ring disabled:cursor-not-allowed md:h-10", riskBadgeClass(a * b), s === a && p === b && "ring-3 ring-ink hover:ring-3 hover:ring-ink")}
              >
                {a * b}
              </button>
            ))}
          </React.Fragment>
        ))}
      </div>
      {guide ? (
        <div className="space-y-2.5 rounded-xl bg-muted p-3 text-[13px] leading-relaxed break-keep">
          {([["강도", SEVERITY_GUIDE], ["빈도", FREQUENCY_GUIDE]] as const).map(([name, list]) => (
            <dl key={name} className="space-y-0.5">
              {list.map((x) => <div key={x.value} className="flex gap-2"><dt className="shrink-0 font-bold">{name} {x.value}</dt><dd className="text-muted-foreground">{x.label}</dd></div>)}
            </dl>
          ))}
        </div>
      ) : (
        (sev || freq) && <p className="text-[13px] leading-relaxed break-keep text-muted-foreground">{[sev && `강도 ${s} ${sev}`, freq && `빈도 ${p} ${freq.split(" — ")[0]}`].filter(Boolean).join(", ")}</p>
      )}
    </div>
  );
}

function CheckLine({ checked, disabled, onChange, children }: { checked: boolean; disabled?: boolean; onChange: () => void; children: React.ReactNode }) {
  return (
    <label className={cn("flex min-h-11 items-center gap-2.5 py-1 text-[15px] leading-snug break-keep md:min-h-8 md:text-sm", !disabled && "cursor-pointer")}>
      <Checkbox className="max-md:size-6" disabled={disabled} checked={checked} onChange={onChange} />
      <span className="min-w-0">{children}</span>
    </label>
  );
}

/* ── 1단계: 작업 정보 ───────────────────────────────────── */
function StepInfo({ draft, patch, canWrite, processes, staff, onLoad }: { draft: JobAssessment; patch: (p: Partial<JobAssessment>) => void; canWrite: boolean; processes: string[]; staff: string[]; onLoad?: () => void }) {
  const text = (label: string, key: "content" | "subCategory" | "detailCategory", placeholder: string) => (
    <Field label={label}>
      <Input aria-label={label} disabled={!canWrite} data-req={!draft[key].trim() ? "empty" : undefined} value={draft[key]} onChange={(e) => patch({ [key]: e.target.value })} placeholder={placeholder} />
    </Field>
  );
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:items-start">
      <div className="space-y-3">
        {onLoad && (
          <button type="button" onClick={onLoad} className="flex h-[52px] w-full items-center rounded-2xl border bg-card px-4 text-left text-[15px] font-bold hover:bg-muted md:hidden">
            <span className="flex-1">지난 작업평가에서 불러오기</span><ChevronRight className="size-5" />
          </button>
        )}
        <section className={cn(CARD, "space-y-4")}>
          {text("작업내용", "content", "예: 탈수기 감속기 교체")}
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-4 lg:grid-cols-3">
            <div className="max-lg:col-span-2">
              <Field label="대분류">
                {/* 설정의 공정명 목록을 그대로 쓴다 — 다른 메뉴와 같은 이름을 쓰기 위해서다 */}
                <Select aria-label="대분류" className="w-full" disabled={!canWrite} data-req={!draft.mainCategory ? "empty" : undefined} value={draft.mainCategory} onChange={(e) => patch({ mainCategory: e.target.value })}>
                  <option value="">고르세요</option>
                  {(draft.mainCategory && !processes.includes(draft.mainCategory) ? [...processes, draft.mainCategory] : processes).map((p) => <option key={p} value={p}>{p}</option>)}
                </Select>
              </Field>
            </div>
            {text("중분류", "subCategory", "예: 탈수기")}
            {text("세분류", "detailCategory", "예: 감속기")}
          </div>
          <Field label="팀">
            <div className="flex gap-1.5 rounded-xl" data-req={!draft.team ? "empty" : undefined}>
              {JOB_TEAMS.map((t) => <button key={t} type="button" disabled={!canWrite} aria-pressed={draft.team === t} onClick={() => patch({ team: t })} className={cn(chip(draft.team === t), "min-w-0 flex-1 px-0 md:min-h-10")}>{t}</button>)}
            </div>
          </Field>
          <div className="grid grid-cols-2 gap-x-2.5 gap-y-4">
            <Field label="평가일자">
              <Input type="date" aria-label="평가일자" className="max-md:px-2" disabled={!canWrite} data-req={!draft.date ? "empty" : undefined} value={draft.date} onChange={(e) => patch({ date: e.target.value })} />
            </Field>
            <Field label="평가 구분">
              <Select aria-label="평가 구분" className="w-full" disabled={!canWrite} value={draft.evalType} onChange={(e) => patch({ evalType: e.target.value as JobAssessment["evalType"] })}>
                {JOB_EVAL_TYPES.map((t) => <option key={t} value={t}>{t}</option>)}
              </Select>
            </Field>
            <Field label="평가자">
              <NamePick label="평가자" required options={staff} disabled={!canWrite} value={draft.evaluator} onChange={(evaluator) => patch({ evaluator })} />
            </Field>
            <Field label="승인자">
              {/* 설정 → 직원 명단에서 '승인자'로 지정한 사람만 고른다 */}
              <ApproverSelect className={`w-full${!draft.approvedBy.trim() ? " req-empty" : ""}`} disabled={!canWrite} value={draft.approvedBy} onChange={(approvedBy) => patch({ approvedBy })} />
            </Field>
          </div>
        </section>
      </div>
      <section className={cn(CARD, "space-y-4")}>
        <div className="flex items-center gap-2">
          <h2 className="flex-1 text-base font-bold">JRA 등급</h2>
          <span className="rounded-full bg-secondary px-3 py-1 text-[15px] font-bold">{draft.jraI === null || draft.jraF === null || draft.jraP === null ? "점수를 고르세요" : jraLabel(draft)}</span>
        </div>
        <ScoreButtons label="강도" required disabled={!canWrite} options={JRA_INTENSITY} value={draft.jraI} onChange={(jraI) => patch({ jraI })} />
        <ScoreButtons label="빈도" required disabled={!canWrite} options={JRA_FREQUENCY} value={draft.jraF} onChange={(jraF) => patch({ jraF })} />
        <ScoreButtons label="가능성" required disabled={!canWrite} options={JRA_PROBABILITY} value={draft.jraP} onChange={(jraP) => patch({ jraP })} />
      </section>
    </div>
  );
}

/* ── 2단계: 참여자 ──────────────────────────────────────── */
function StepPeople({
  draft,
  patch,
  canWrite,
  canSign,
  isNew,
  staff,
  teamOf,
  internalNames,
  toggleStaff,
  selectAllStaff,
  deselectAllStaff,
  patchParticipant,
  onSign,
  onClearSign,
}: {
  draft: JobAssessment;
  patch: (p: Partial<JobAssessment>) => void;
  canWrite: boolean;
  canSign: boolean;
  isNew: boolean;
  staff: string[];
  teamOf: (n: string) => string;
  internalNames: Set<string>;
  toggleStaff: (name: string) => void;
  selectAllStaff: () => void;
  deselectAllStaff: () => void;
  patchParticipant: (id: string, p: Partial<JobParticipant>) => void;
  onSign: (p: JobParticipant) => void;
  onClearSign: (id: string) => void;
}) {
  const list = [...draft.participants.filter((p) => !p.external), ...draft.participants.filter((p) => p.external)];
  const picked = staff.filter((n) => internalNames.has(n)).length;
  const all = picked === staff.length;
  const groups = [...JOB_TEAMS, ""].map((t) => ({ team: t, names: staff.filter((n) => (JOB_TEAMS as readonly string[]).includes(teamOf(n)) ? teamOf(n) === t : t === "") })).filter((g) => g.names.length);
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-2 lg:items-start">
      <div className="space-y-3">
        {canWrite && (
          <section className={cn(CARD, "space-y-3.5")}>
            <div className="flex items-center">
              <h2 className="text-base font-bold">우리 직원 {picked}명</h2>
              {staff.length > 0 && <button type="button" className={LINK} onClick={all ? deselectAllStaff : selectAllStaff}>{all ? "전체 해제" : "전체 선택"}</button>}
            </div>
            {!staff.length && <p className="text-sm text-muted-foreground">설정의 직원 명단이 비어 있습니다. 먼저 직원을 등록하면 여기서 고를 수 있습니다.</p>}
            {groups.map((g) => (
              <div key={g.team} className="space-y-1.5">
                <h3 className="text-[13px] font-bold text-muted-foreground">{g.team || "소속 미지정"}</h3>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-4">
                  {g.names.map((n) => {
                    const on = internalNames.has(n);
                    return <button key={n} type="button" aria-pressed={on} onClick={() => toggleStaff(n)} className={cn(chip(on), "min-w-0 px-1.5")}>{on && <Check className="size-4 shrink-0" />}<span className="truncate">{n}</span></button>;
                  })}
                </div>
              </div>
            ))}
          </section>
        )}
        {/* 외부업체 작업자 참여(2026-11-29) — 외부 참여자는 BP 안전포털에서 서명하면 자동으로 추가된다.
            켜 둔 문서는 서명이 다 모여도 저절로 잠그지 않는다(작업자가 계속 서명하러 오므로) */}
        <section className={cn(CARD, "flex items-center gap-3")}>
          <div className="min-w-0 flex-1">
            <h2 className="text-base font-bold">외부업체 작업자 참여</h2>
            <p className="text-[13px] break-keep text-muted-foreground">{draft.externalJoin ? "BP 안전포털에서 서명하면 저절로 추가됩니다. 서명이 다 모여도 잠기지 않습니다." : "외부업체 작업자가 함께 작업하면 켜 주세요"}</p>
          </div>
          <button type="button" role="switch" aria-checked={!!draft.externalJoin} aria-label="외부업체 작업자 참여" disabled={!canWrite} onClick={() => patch({ externalJoin: !draft.externalJoin })} className={cn("relative h-8 w-[52px] shrink-0 rounded-full transition-colors disabled:opacity-50", draft.externalJoin ? "bg-[#00a875]" : "bg-[#aeb8bd]")}>
            <span className={cn("absolute top-[3px] left-[3px] size-[26px] rounded-full bg-white transition-transform", draft.externalJoin && "translate-x-5")} />
          </button>
        </section>
      </div>
      {list.length > 0 && (
        <section className={cn(CARD, "space-y-2")}>
          <div className="flex items-center"><h2 className="flex-1 text-base font-bold">명단 {list.length}명</h2>{!isNew && <span className="text-sm font-bold text-muted-foreground tabular-nums">서명 {signedParticipants(draft)} / {list.length}</span>}</div>
          {isNew && <p className="text-[13px] text-muted-foreground">서명은 등록한 뒤에 받습니다.</p>}
          <ul className="divide-y">
            {list.map((p) => (
              <li key={p.id} className="flex min-h-14 items-center gap-2 py-1.5">
                {p.external && <span className="shrink-0 rounded-full bg-[#e3eeff] px-2 py-0.5 text-xs font-bold text-[#1d46b8]">외부</span>}
                <div className="min-w-0 flex-1">
                  {/* '미정'은 아직 누가 올지 모를 때 쓴다 */}
                  {p.undecided ? <span className="text-muted-foreground">미정</span> : canWrite && (p.external || !staff.includes(p.name.trim())) ? <Input aria-label="성명" value={p.name} onChange={(e) => patchParticipant(p.id, { name: e.target.value })} placeholder="성명" /> : <b className="block truncate text-[15px]">{p.name || "이름 없음"}</b>}
                </div>
                {!isNew && <div className="w-24 shrink-0"><SignCell participant={p} disabled={!canSign || p.undecided} hint={p.undecided ? "'미정'인 자리에는 서명할 수 없습니다" : undefined} onOpen={() => onSign(p)} onClear={() => onClearSign(p.id)} /></div>}
                {canWrite && (
                  <Popup label={`${p.name || "참여자"} 메뉴`} className="w-44" triggerClassName="grid size-10 place-content-center rounded-xl hover:bg-muted" trigger={<Ellipsis className="size-5" />}>
                    {(close) => (
                      <>
                        <button type="button" className="flex h-11 w-full items-center rounded-lg px-3 text-[15px] hover:bg-muted" onClick={() => { close(); patchParticipant(p.id, { undecided: !p.undecided }); }}>{p.undecided ? "이름 적기" : "미정으로 두기"}</button>
                        <button
                          type="button"
                          className="flex h-11 w-full items-center rounded-lg px-3 text-[15px] text-destructive hover:bg-muted"
                          onClick={() => {
                            close();
                            if (p.sign && !confirm("이미 받은 서명도 함께 지워집니다. 계속할까요?")) return;
                            patch({ participants: draft.participants.filter((x) => x.id !== p.id) });
                          }}
                        >명단에서 빼기</button>
                      </>
                    )}
                  </Popup>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

/* ── 3단계: 위험성평가 ──────────────────────────────────── */
/** 작업순서 진행선 — 다 채운 순서는 초록, 빈칸이 있으면 주황 테두리. 휴대폰은 번호만, 태블릿·PC는 아래에 이름도 */
function Rail({ rows, current, blanks, canWrite, onOpen, onAdd }: { rows: JobRow[]; current?: string; blanks: Blank[]; canWrite: boolean; onOpen: (id: string) => void; onAdd: (kind: JobRow["kind"]) => void }) {
  const bar = React.useRef<HTMLDivElement>(null);
  // 순서가 많아 줄이 넘치면 지금 쓰는 순서가 보이게 옆으로 민다
  React.useEffect(() => {
    const el = bar.current, on = el?.querySelector<HTMLElement>('[aria-current="true"]')?.parentElement;
    if (el && on) el.scrollLeft = on.offsetLeft - el.clientWidth / 2 + on.clientWidth / 2;
  }, [current, rows.length]);
  const bad = (r?: JobRow) => !r || blanks.some((b) => b.rowId === r.id);
  return (
    <div className="flex items-start gap-1 md:gap-2">
      <div ref={bar} role="group" aria-label="작업순서" className="no-scrollbar relative -my-1 min-w-0 flex-1 overflow-x-auto py-1 max-md:-ml-2">
        <ol className="flex">
          {rows.map((r, i) => {
            const on = r.id === current, end = r.kind === "finish";
            const name = end ? "작업 종료" : r.stepName.trim() || "이름 없음";
            return (
              <li key={r.id} className="relative max-w-[150px] min-w-11 flex-1 md:min-w-24">
                {i < rows.length - 1 && <span aria-hidden className={cn("absolute top-[21px] left-1/2 h-0.5 w-full", bad(r) || bad(rows[i + 1]) ? "bg-[#cbd2d6]" : "bg-[#00a875]")} />}
                <button type="button" aria-current={on} aria-label={`${end ? name : `${i + 1}번 ${name}`}${bad(r) ? ", 빈칸 있음" : ""}`} title={name} onClick={() => onOpen(r.id)} className="group relative flex w-full flex-col items-center outline-none">
                  <span className="grid h-11 place-content-center">
                    <span className={cn("grid size-8 place-content-center rounded-full border-2 text-[15px] font-bold tabular-nums group-focus-visible:ring-4 group-focus-visible:ring-ring/50 md:size-9", on ? "border-ink bg-ink text-white ring-4 ring-[#d5dce0]" : bad(r) ? "border-[#e08a00] bg-background text-[#7a4b00] group-hover:bg-[#fff8e1]" : "border-[#00a875] bg-[#00a875] text-white")}>
                      {end ? <Check className="size-4" /> : i + 1}
                    </span>
                  </span>
                  <span className={cn("line-clamp-2 min-h-9 px-1.5 text-center text-[13px] leading-[18px] break-keep wrap-anywhere max-md:hidden", on ? "font-bold" : "font-medium", !end && !r.stepName.trim() && "text-muted-foreground")}>{name}</span>
                </button>
              </li>
            );
          })}
        </ol>
      </div>
      {canWrite && !rows.some((r) => r.kind === "finish") && <button type="button" onClick={() => onAdd("finish")} className="h-11 shrink-0 rounded-xl border border-dashed border-[#aeb8bd] px-3 text-sm font-bold hover:bg-muted">종료 추가</button>}
      {canWrite && <button type="button" onClick={() => onAdd("normal")} aria-label="작업순서 추가" title="작업순서 추가" className="grid size-11 shrink-0 place-content-center rounded-xl border border-dashed border-[#aeb8bd] bg-background hover:bg-muted"><Plus className="size-5" /></button>}
    </div>
  );
}

function RowEditor({ row, no, before, part, onPart, canWrite, threshold, people, staff, patch, menu }: {
  row: JobRow;
  no: number;
  /** 바로 앞 작업순서 — 보호구를 그대로 가져올 때 쓴다 */
  before?: JobRow;
  /** 좁은 화면에서 보이는 칸. null이면 셋을 나란히(PC) */
  part: Part | null;
  onPart: (p: Part) => void;
  canWrite: boolean;
  threshold: number;
  people: string[];
  staff: string[];
  patch: (p: Partial<JobRow>) => void;
  menu: React.ReactNode;
}) {
  const { settings } = useStore();
  const codes = React.useMemo(() => allTypes(settings), [settings]);
  const [morePpe, setMorePpe] = React.useState(false);
  const [opinion, setOpinion] = React.useState(!!row.opinion);
  const off = !canWrite;
  const risk = riskOf(row.p, row.s);
  const post = riskOf(row.p2, row.s2);
  const over = risk !== null && risk >= threshold;
  const actions = actionsForCode(settings, row.hazardCode);
  // 설정에서 빠진 예전 후보라도 체크돼 있으면 보여 준다(서식에는 찍히므로)
  const candidates = [...actions, ...row.actions.filter((a) => !actions.includes(a))];
  const noAction = row.actions.length + row.customActions.filter(Boolean).length === 0;

  const owner = (
    <Field label="담당자">
      <NamePick label="담당자" required={needsOwner(row)} options={people} others={staff} disabled={off} value={row.owner} onChange={(v) => patch({ owner: v })} />
    </Field>
  );
  const opinionBox = opinion || row.opinion ? (
    <Field label="종사자 의견"><Textarea rows={2} className="min-h-16" disabled={off} value={row.opinion} onChange={(e) => patch({ opinion: e.target.value })} placeholder="근로자 의견" /></Field>
  ) : canWrite && (
    <button type="button" className={cn(LINK, "ml-0 text-foreground")} onClick={() => setOpinion(true)}><Plus className="size-4" />종사자 의견 적기</button>
  );

  if (row.kind === "finish")
    return (
      <section className={cn(CARD, "space-y-4 lg:max-w-3xl")}>
        <div className="flex min-h-9 items-center"><h2 className="flex-1 text-base font-bold">작업 종료</h2>{menu}</div>
        <Field label="마칠 때 확인" note={`${row.finishItems.length} / ${FINISH_ITEMS.length}`}>
          {FINISH_ITEMS.map((x) => <CheckLine key={x} disabled={off} checked={row.finishItems.includes(x)} onChange={() => patch({ finishItems: toggleIn(row.finishItems, x) })}>{x}</CheckLine>)}
        </Field>
        {owner}
        {opinionBox}
      </section>
    );

  const hazard = (
    <>
      <Field label="작업순서"><Textarea rows={1} className="min-h-11 md:min-h-10 md:py-2" aria-label="작업순서" disabled={off} data-req={!row.stepName.trim() ? "empty" : undefined} value={row.stepName} onChange={(e) => patch({ stepName: e.target.value })} placeholder="예: 밸브 개폐 조작" /></Field>
      <Field label="위험분류">
        {/* 설정 분류표의 위험코드 — 바꾸면 조치 체크를 비운다(실제로 한 조치만 사람이 체크, 2026-11-14) */}
        <Select aria-label="위험분류" className="w-full" disabled={off} data-req={!row.hazardCode ? "empty" : undefined} value={row.hazardCode} onChange={(e) => patch({ hazardCode: e.target.value, actions: [] })}>
          <option value="">고르세요</option>
          {row.hazardCode && !codes.some((c) => c.code === row.hazardCode) && <option value={row.hazardCode}>{codeLabel(settings, row.hazardCode)}</option>}
          {codes.map((t) => <option key={t.code} value={t.code}>{t.code} {t.label}</option>)}
        </Select>
      </Field>
      <Field label="위험요인"><Textarea rows={2} className="min-h-16" aria-label="위험요인" disabled={off} data-req={!row.factor.trim() ? "empty" : undefined} value={row.factor} onChange={(e) => patch({ factor: e.target.value })} placeholder="예: 줄걸이 이탈로 낙하" /></Field>
      <Field label="보호구" action={canWrite && before && <button type="button" className={LINK} onClick={() => patch({ ppes: [...before.ppes], ppeEtc: before.ppeEtc })}>앞 순서와 같게</button>}>
        <div className="flex flex-wrap gap-1.5">
          {PPE_ITEMS.filter((x) => morePpe || row.ppes.includes(x)).map((x) => <button key={x} type="button" disabled={off} aria-pressed={row.ppes.includes(x)} onClick={() => patch({ ppes: toggleIn(row.ppes, x) })} className={chip(row.ppes.includes(x))}>{x}</button>)}
          {canWrite && <button type="button" aria-expanded={morePpe} onClick={() => setMorePpe(!morePpe)} className={chip(false)}>{morePpe ? "접기" : row.ppes.length ? "더 고르기" : "고르기"}<ChevronDown className={cn("size-4", morePpe && "rotate-180")} /></button>}
        </div>
        {(morePpe || row.ppeEtc) && <Input aria-label="기타 보호구" disabled={off} value={row.ppeEtc} onChange={(e) => patch({ ppeEtc: e.target.value })} placeholder="기타 보호구" />}
      </Field>
    </>
  );
  const score = (
    <>
      <Field label="현재 조치사항" note="지금 하는 것만" action={canWrite && <button type="button" className={LINK} onClick={() => patch({ customActions: [...row.customActions, ""] })}>직접 적기</button>}>
        {candidates.length > 0 ? (
          <div className="rounded-lg" data-req={noAction ? "empty" : undefined}>{candidates.map((x) => <CheckLine key={x} disabled={off} checked={row.actions.includes(x)} onChange={() => patch({ actions: toggleIn(row.actions, x) })}>{x}</CheckLine>)}</div>
        ) : (
          <p className="rounded-lg bg-muted px-3 py-2.5 text-sm text-muted-foreground" data-req={noAction ? "empty" : undefined}>{row.hazardCode ? "이 분류에는 준비된 항목이 없습니다. 직접 적어 주세요." : "위험분류를 먼저 고르세요."}</p>
        )}
        {row.customActions.map((text, i) => (
          <div key={i} className="flex items-center gap-1">
            <Input aria-label={`직접 적은 조치 ${i + 1}`} disabled={off} value={text} onChange={(e) => patch({ customActions: row.customActions.map((x, j) => (j === i ? e.target.value : x)) })} placeholder="조치 내용" />
            {canWrite && <Button variant="ghost" size="icon" className="text-destructive hover:text-destructive" aria-label="항목 삭제" onClick={() => patch({ customActions: row.customActions.filter((_, j) => j !== i) })}><Trash2 /></Button>}
          </div>
        ))}
      </Field>
      <RiskGrid s={row.s} p={row.p} disabled={off} threshold={threshold} onPick={(s, p) => patch({ s, p })} />
    </>
  );
  /** 감소대책을 적기 전에는 조치 후 점수를 매길 수 없다 */
  const canPost = row.measure.trim().length > 0;
  const measure = (
    <>
      <Field label="감소대책" note={over ? `${risk}점이라 꼭 적어야 합니다` : undefined}>
        <Textarea
          rows={2}
          className="min-h-20"
          aria-label="감소대책"
          disabled={off}
          data-req={!canPost && over ? "empty" : undefined}
          value={row.measure}
          // 감소대책을 지우면 조치 후 점수도 함께 비운다(근거 없는 점수가 남지 않게)
          onChange={(e) => patch(e.target.value.trim() ? { measure: e.target.value } : { measure: e.target.value, s2: null, p2: null })}
          placeholder="위험을 줄일 방법"
        />
      </Field>
      <ScoreButtons label="조치 후 강도" clearable disabled={off || !canPost} hint={canPost ? undefined : "감소대책을 먼저 적으세요"} options={SEVERITY_GUIDE} value={row.s2} onChange={(s2) => patch({ s2 })} />
      <ScoreButtons label="조치 후 빈도" clearable disabled={off || !canPost} options={FREQUENCY_GUIDE} value={row.p2} onChange={(p2) => patch({ p2 })} />
      {post !== null && (
        <p className={cn("flex items-center gap-2 rounded-xl px-3 py-2.5 text-lg font-extrabold", riskBadgeClass(post))}>{risk !== null && <>{risk}<ArrowRight className="size-4" aria-label="에서" /></>}{post}점<span className="text-sm font-bold">{post >= threshold ? "허용 불가능" : "허용 가능"}</span></p>
      )}
      {owner}
      {opinionBox}
    </>
  );
  const cols = [hazard, score, measure];

  if (part === null)
    return (
      <div className="grid grid-cols-3 items-start gap-4">
        {cols.map((c, i) => (
          <section key={i} aria-label={PARTS[i]} className={cn(CARD, "space-y-4 self-stretch")}>
            <div className="flex h-9 items-center gap-2"><h2 className="flex-1 text-base font-bold">{PARTS[i]}</h2>{i === 0 && menu}</div>
            {c}
          </section>
        ))}
      </div>
    );
  return (
    <div className="space-y-3">
      <Segment label={`${no}번 순서 작성`} className="bg-[#e3e8ea] md:w-full [&>button]:md:flex-1" value={String(part)} onChange={(k) => onPart(Number(k) as Part)} items={PARTS.map((label, i) => ({ key: String(i), label }))} />
      <section className={cn(CARD, "space-y-4")}>
        <div className="flex min-h-11 items-center gap-2">
          <h2 className="min-w-0 flex-1 text-[15px] leading-snug font-bold break-keep">{no}. {row.stepName || "이름 없음"}{part > 0 && row.factor && <span className="block text-sm font-normal text-muted-foreground">{row.factor}</span>}</h2>
          {menu}
        </div>
        {cols[part]}
      </section>
    </div>
  );
}

/* ── 4단계: 확인 ────────────────────────────────────────── */
function StepCheck({ draft, patch, patchRow, canWrite, threshold, blanks, people, staff, onJump, onSheet }: {
  draft: JobAssessment;
  patch: (p: Partial<JobAssessment>) => void;
  patchRow: (id: string, p: Partial<JobRow>) => void;
  canWrite: boolean;
  threshold: number;
  blanks: Blank[];
  people: string[];
  staff: string[];
  onJump: (b: Blank) => void;
  onSheet: () => void;
}) {
  const rows = scoredRows(draft);
  const over = rows.filter((r) => (riskOf(r.p, r.s) ?? 0) >= threshold).length;
  const lines = (list: Blank[]) => (
    <ul className="space-y-1.5">
      {list.map((b) => (
        <li key={b.label}>
          {canWrite && b.rowId && b.label.endsWith("담당자") ? (
            <div className="space-y-1"><span className="text-[15px]">{b.label}</span><NamePick label={b.label} options={people} others={staff} value="" onChange={(owner) => patchRow(b.rowId!, { owner })} /></div>
          ) : (
            <button type="button" onClick={() => onJump(b)} className="flex min-h-11 w-full items-center gap-2 rounded-xl border bg-background px-3 text-left text-[15px] hover:bg-muted md:min-h-10 md:text-sm"><span className="min-w-0 flex-1">{b.label}</span><span className="text-[13px] text-muted-foreground">채우기</span><ChevronRight className="size-4" /></button>
          )}
        </li>
      ))}
    </ul>
  );
  const must = blanks.filter((b) => b.must), rest = blanks.filter((b) => !b.must);
  const allPre = PRE_JOB_ITEMS.every((x) => draft.preJobs.includes(x));
  return (
    <div className="grid gap-3 md:gap-4 lg:grid-cols-2 lg:items-start">
      <div className="space-y-3">
        {must.length > 0 && (
          <section className={cn(CARD, "space-y-3 border-[#f0b429] bg-[#fffbef]")}>
            <h2 className="flex items-center gap-2 text-base font-bold text-[#7a4b00]"><TriangleAlert className="size-[18px]" />채워야 저장됩니다 {must.length}개</h2>
            {lines(must)}
          </section>
        )}
        {rest.length > 0 && (
          <section className={cn(CARD, "space-y-3")}>
            <h2 className="text-base font-bold">비어 있는 칸 {rest.length}개</h2>
            {lines(rest)}
          </section>
        )}
        {!blanks.length && <p className={cn(CARD, "flex items-center gap-2 font-bold text-accent-foreground")}><Check className="size-5" />빈칸이 없습니다</p>}
        <section className={cn(CARD, "space-y-3")}>
          <dl className="grid grid-cols-3 text-center">
            {[["작업순서", `${rows.length}개`], ["허용 불가능", `${over}개`], ["참여자", `${draft.participants.length}명`]].map(([k, v], i) => (
              <div key={k} className="flex flex-col-reverse"><dt className="text-[13px] text-muted-foreground">{k}</dt><dd className={cn("text-xl font-extrabold tabular-nums", i === 1 && over > 0 && "text-[#a91f1f]")}>{v}</dd></div>
            ))}
          </dl>
          <Button variant="outline" className="w-full max-md:hidden" onClick={onSheet}>서식 보기</Button>
        </section>
      </div>
      <section className={cn(CARD, "space-y-1")}>
        <div className="mb-1 flex items-center gap-2">
          <h2 className="text-base font-bold">작업 전 준비 <span className="text-accent-foreground tabular-nums">{draft.preJobs.length} / {PRE_JOB_ITEMS.length}</span></h2>
          {canWrite && <button type="button" className={LINK} onClick={() => patch({ preJobs: allPre ? [] : [...PRE_JOB_ITEMS] })}>{allPre ? "모두 해제" : "모두 확인"}</button>}
        </div>
        {PRE_JOB_ITEMS.map((x) => <CheckLine key={x} disabled={!canWrite} checked={draft.preJobs.includes(x)} onChange={() => patch({ preJobs: toggleIn(draft.preJobs, x) })}>{x}</CheckLine>)}
      </section>
    </div>
  );
}

/* ── 서명 ───────────────────────────────────────────────── */
function SignCell({
  participant,
  disabled,
  hint,
  onOpen,
  onClear,
}: {
  participant: JobParticipant;
  disabled: boolean;
  hint?: string;
  onOpen: () => void;
  onClear: () => void;
}) {
  const url = usePhotoUrl(participant.sign);
  if (!participant.sign) {
    return (
      <Button variant="outline" size="sm" className="w-full" disabled={disabled} onClick={onOpen} title={hint}>
        <PenLine className="size-3.5" /> 서명
      </Button>
    );
  }
  return (
    <div className="flex items-center gap-1">
      <button
        type="button"
        disabled={disabled}
        onClick={onOpen}
        onContextMenu={(e) => e.preventDefault()}
        title={disabled ? hint : "다시 서명"}
        className={cn(
          // no-callout: 받아 둔 서명을 길게 눌러도 '이미지 저장' 메뉴가 뜨지 않게 한다
          "no-callout h-9 flex-1 overflow-hidden rounded-xl bg-input/40 ring-1 ring-foreground/5",
          disabled ? "cursor-default" : "cursor-pointer hover:bg-input/70",
        )}
      >
        {url && <img src={url} alt={`${participant.name} 서명`} className="h-full w-full object-contain p-0.5" />}
      </button>
      <Button
        variant="ghost"
        size="icon-sm"
        disabled={disabled}
        className="text-destructive hover:text-destructive"
        onClick={onClear}
        aria-label="서명 지우기"
      >
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  );
}

function SignDialog({
  participant,
  onClose,
  onSave,
}: {
  participant: JobParticipant | null;
  onClose: () => void;
  onSave: (dataUrl: string) => Promise<void>;
}) {
  const canvasRef = React.useRef<HTMLCanvasElement | null>(null);
  const [busy, setBusy] = React.useState(false);

  const clear = () => {
    const c = canvasRef.current;
    const ctx = c?.getContext("2d");
    if (c && ctx) ctx.clearRect(0, 0, c.width, c.height);
  };

  const save = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    setBusy(true);
    try {
      await onSave(signatureDataUrl(canvas));
    } catch (e) {
      alert(`서명을 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={!!participant} onClose={onClose} className="no-callout max-w-lg sm:max-w-[min(96vw,1600px)] max-h-[96vh]">
      <DialogHeader>
        <DialogTitle>{participant?.name || "참여자"} 서명</DialogTitle>
      </DialogHeader>
      <p className="text-sm text-muted-foreground">아래 칸에 손가락이나 펜으로 서명해 주세요.</p>
      {participant && <SignatureCanvas onReady={(c) => (canvasRef.current = c)} />}
      <DialogFooter>
        <Button variant="outline" onClick={clear}>
          <Eraser className="size-3.5" /> 지우기
        </Button>
        <Button variant="outline" onClick={onClose}>
          취소
        </Button>
        <Button disabled={busy} onClick={() => void save()}>
          {busy ? "저장 중…" : "저장"}
        </Button>
      </DialogFooter>
    </Dialog>
  );
}
