/**
 * 작업 위험성평가 — 목록에서 행을 클릭하면 여는 **완성본 미리보기**.
 *
 * 인쇄 서식(JobAssessmentSheet)을 화면 밖에 숨기지 않고 그대로 띄운다 — 실제로
 * 인쇄하면 어떻게 나오는지 화면에서 바로 확인할 수 있게 하려는 것이다. 다른 문서처럼
 * 곧장 작성화면(5단계 마법사)을 여는 대신, 완성본을 먼저 보여주고 고칠 게 있으면
 * '수정' 버튼으로 넘어간다 — 실수로 값을 건드릴 걱정 없이 훑어볼 수 있다.
 */
import * as React from "react";
import { ArrowLeft, Lock, Pencil, Printer, Signature } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { JobAssessmentContinuousSheet, JobAssessmentSheet } from "@/print/JobAssessmentSheet";
import { JobAssessmentSignPopup } from "@/pages/JobAssessmentSignPopup";
import { SignablePreview } from "@/components/signablePreview";
import { approverSignEnabled } from "@/lib/jobAssessment";
import { jraGrade, jraLabel, jraScore, signedParticipants, type JobAssessment } from "@/lib/jobAssessment";
import { cn } from "@/lib/utils";
import { JobSummary } from "@/components/jobSummary";
import { Segment, useDetailHead, useMedia } from "@/components/pageHead";
import { DocPane, shortDay, type SplitMenu } from "@/components/splitDocs";
import { useStore } from "@/store";
import { printDoc } from "@/lib/printDoc";

const JRA_TONE: Record<string, string> = {
  "A(고위험)": "bg-[#fbe3e3] text-[#a91f1f]",
  "B(중위험)": "bg-[#fff0c7] text-[#7a4b00]",
  "C(저위험)": "text-muted-foreground",
};

const JRA_PHONE: Record<string, string> = {
  A: "bg-[#fbe3e3] text-[#a91f1f]",
  B: "bg-[#fff0c7] text-[#7a4b00]",
  C: "bg-[#ddf5ea] text-[#0a6b4b]",
};

export function JobAssessmentPreview({
  job,
  canEdit,
  onBack,
  onEdit,
  split,
}: {
  job: JobAssessment;
  /** 게스트도 작업평가는 직접 관리하므로 canJobAssessment를 그대로 받는다 */
  canEdit: boolean;
  onBack: () => void;
  onEdit: () => void;
  /** PC 2열 — 목록 옆 칸에 맞춘 모양으로 그린다 */
  split?: SplitMenu;
}) {
  const { settings, signJobAssessment, saveJobAssessment, identity } = useStore();
  const phone = useMedia("(max-width: 767px)");
  const [tab, setTab] = React.useState<"summary" | "sheet">("summary");
  useDetailHead(undefined, onBack, !!split);
  const grade = jraGrade(jraScore(job));
  const signed = signedParticipants(job);
  const [signOpen, setSignOpen] = React.useState(false);
  const canSign = canEdit && (!job.locked || identity.role === "admin");

  const onSign = async (target: string, image: string | null, name?: string) => {
    // '미정' 자리 — 이름을 먼저 채워 저장한 뒤 서명한다
    if (name) await saveJobAssessment({ ...job, participants: job.participants.map((p) => (p.id === target ? { ...p, name, undecided: false } : p)) });
    await signJobAssessment(job.id, target, image);
  };
  const blocked = (t: string) => (t === "approver" && !approverSignEnabled(job, settings.jobAssessment.approverRequireAll) ? "평가자 서명 후에 승인자가 서명할 수 있습니다." : null);

  if (split)
    return (
      <>
        <DocPane
          title={job.content || "작업 내용 미입력"}
          sub={[shortDay(job.date), `JRA ${jraLabel(job)}`, job.evaluator && `평가자 ${job.evaluator}`].filter(Boolean).join(" · ")}
          canSign={canSign}
          onSign={() => setSignOpen(true)}
          canEdit={canEdit}
          onEdit={onEdit}
          menu={split}
        >
          <SignablePreview
        fit="width"
        canSign={canSign}
        deps={job}
        sections={["평가자 · 승인자", "내부 참여자", "외부 참여자", "담당자"]}
        onSign={onSign}
        blocked={blocked}
      >
        <JobAssessmentContinuousSheet job={job} />
      </SignablePreview>
        </DocPane>
      <JobAssessmentSignPopup
        job={job}
        open={signOpen}
        onClose={() => setSignOpen(false)}
        approverRequireAll={settings.jobAssessment.approverRequireAll}
        onSign={(target, image) => signJobAssessment(job.id, target, image).then(() => undefined)}
      />
        <JobAssessmentSheet job={job} />
      </>
    );

  return (
    <div className="space-y-4">
      {/* 휴대폰 머리 — 작업 이름 · 등급 · 요약/원본 고르기 */}
      <div className="no-print -mx-4 -mt-4 space-y-3 border-b bg-background px-4 py-4 md:hidden">
        <div className="flex items-start gap-2">
          <div className="min-w-0 flex-1">
            <h1 className="text-xl leading-snug font-extrabold break-keep wrap-anywhere">{job.content || "작업 내용 미입력"}</h1>
            <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-sm text-muted-foreground">
              {[job.date?.replaceAll("-", ".") || "일자 미입력", job.team].filter(Boolean).join(" · ")}
              <span className={cn("rounded-full px-2.5 py-0.5 font-bold", JRA_PHONE[grade[0]])}>JRA {jraLabel(job)}</span>
              {job.locked && <span className="inline-flex items-center gap-1 rounded-full bg-secondary px-2.5 py-0.5 font-bold"><Lock className="size-3.5" />잠김</span>}
            </p>
          </div>
          <Button variant="ghost" size="icon" className="-mt-1 -mr-2 size-11" onClick={() => printDoc()} aria-label="인쇄"><Printer className="size-5" /></Button>
        </div>
        <Segment label="보기" value={tab} onChange={setTab} items={[{ key: "summary", label: "요약" }, { key: "sheet", label: "원본 서식" }]} />
      </div>

      <div className="no-print hidden md:flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="목록으로">
            <ArrowLeft />
          </Button>
          <div>
            <div className="font-heading text-lg leading-snug font-extrabold break-keep">작업 위험성평가 미리보기</div>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              {job.date || "일자 미입력"} ·{" "}
              {[job.mainCategory, job.subCategory].filter(Boolean).join(" · ") || "분류 미입력"}
              <Badge variant="outline" className={cn(JRA_TONE[grade])}>
                JRA {jraLabel(job)}
              </Badge>
              {job.participants.length > 0 && (
                <Badge variant="outline">
                  서명 {signed}/{job.participants.length}
                </Badge>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setSignOpen(true)}
            disabled={!canSign}
            title={canSign ? "평가자·참여자·승인자 서명을 받습니다" : "서명 권한이 없거나 잠긴 문서입니다"}
          >
            <Signature className="size-3.5" /> 서명하기
          </Button>
          <Button variant="outline" onClick={() => printDoc()} aria-label="인쇄" title="인쇄"><Printer />인쇄</Button>
          <Button
            variant="outline"
            onClick={onEdit}
            disabled={!canEdit}
            title={canEdit ? "작성화면에서 고칩니다" : "수정 권한이 없습니다"}
          >
            <Pencil className="size-3.5" /> 수정
          </Button>
        </div>
      </div>

      <JobAssessmentSignPopup
        job={job}
        open={signOpen}
        onClose={() => setSignOpen(false)}
        approverRequireAll={settings.jobAssessment.approverRequireAll}
        onSign={(target, image) => signJobAssessment(job.id, target, image).then(() => undefined)}
      />

      {/* 화면 미리보기는 페이지를 나누지 않고 한 장처럼 이어서 보여준다 — 실제 인쇄(A4
          여러 장)와는 모양이 다를 수 있다. 이 블록은 진짜 .print-root가 아니라서
          no-print를 붙여도 인쇄 내용에는 영향이 없다(오히려 화면 전용 프리뷰가 그대로
          찍히는 걸 막아 준다) */}
      {/* 문서 위 서명 — 서명 칸을 눌러 바로 서명, PC는 오른쪽에 서명 현황. 승인자는 다른 서명이 갖춰진 뒤에 */}
      {phone && tab === "summary" ? <JobSummary job={job} canSign={canSign} onSign={onSign} blocked={blocked} /> : <SignablePreview
        canSign={canSign}
        deps={job}
        sections={["평가자 · 승인자", "내부 참여자", "외부 참여자", "담당자"]}
        onSign={onSign}
        blocked={blocked}
      >
        <JobAssessmentContinuousSheet job={job} />
      </SignablePreview>}

      {/* 휴대폰 아래 버튼 줄 */}
      <div className="no-print phone-bar fixed inset-x-0 bottom-0 z-30 m-0! flex gap-2 border-t bg-background px-4 pt-2.5 pb-[calc(10px+env(safe-area-inset-bottom))] md:hidden">
        <Button variant="outline" size="lg" className="w-28" disabled={!canEdit} onClick={onEdit}>수정</Button>
        <Button size="lg" className="flex-1" disabled={!canSign} onClick={() => setSignOpen(true)}>서명하기</Button>
      </div>

      {/* 실제 인쇄물은 이쪽이다 — 기본적으로 화면에는 숨겨져 있고(.print-root 규칙)
          인쇄할 때만 A4 여러 장으로 나뉘어 찍힌다. */}
      <JobAssessmentSheet job={job} />
    </div>
  );
}
