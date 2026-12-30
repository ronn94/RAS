/**
 * 일일교육 — 목록에서 행을 클릭하면 여는 **완성본 미리보기**.
 *
 * TBM·작업평가와 같은 구성이다: 화면에는 쪽을 나누지 않은 연속 서식을 띄우고(훑어보기
 * 좋다), 실제 인쇄물은 숨은 `.print-root`가 맡는다. 고칠 게 있으면 '수정'으로 넘어간다.
 */
import * as React from "react";
import { ArrowLeft, Pencil, Printer, Signature } from "lucide-react";
import { Badge, Button } from "@/components/ui";
import { EducationContinuousSheet, EducationSheet } from "@/print/EducationSheet";
import { EducationSignPopup } from "@/pages/EducationSignPopup";
import { SignablePreview } from "@/components/signablePreview";
import { educationFullySigned, signedEducationAttendees, type Education } from "@/lib/routine";
import { PhoneDocBar, PhoneDocHead, type SummaryTab } from "@/components/docSummary";
import { EducationSummary } from "@/components/routineSummary";
import { useDetailHead, useMedia } from "@/components/pageHead";
import { DocPane, shortDay, type SplitMenu } from "@/components/splitDocs";
import { useSignGuard } from "@/components/signGuard";
import { routineOwner } from "@/lib/signRule";
import { useStore } from "@/store";
import { printDoc } from "@/lib/printDoc";

export function EducationPreview({
  education,
  canWrite,
  canSign: canSignPermission,
  onBack,
  onEdit,
  split,
}: {
  education: Education;
  /** '수정' 버튼 — canEducationWrite(기본 관리자 전용)를 받는다 */
  canWrite: boolean;
  /** '서명하기' 버튼 — canRoutine(기본 켜짐)을 받는다. 등록·수정과 무관하게
   * 참석자가 직접 서명하는 것은 그대로 열려 있다 */
  canSign: boolean;
  onBack: () => void;
  onEdit: () => void;
  /** PC 2열 — 목록 옆 칸에 맞춘 모양으로 그린다 */
  split?: SplitMenu;
}) {
  const { signRoutine, identity } = useStore();
  const phone = useMedia("(max-width: 767px)");
  const [tab, setTab] = React.useState<SummaryTab>("summary");
  useDetailHead(undefined, onBack, !!split);
  const guard = useSignGuard((t) => routineOwner(education, t));
  const [signOpen, setSignOpen] = React.useState(false);
  const canSign = canSignPermission && (!education.locked || identity.role === "admin");
  const signed = signedEducationAttendees(education);

  if (split)
    return (
      <>
        <DocPane
          title={education.title || "제목 없음"}
          sub={[`${shortDay(education.date)} ${education.startTime}~${education.endTime}`, education.instructorName && `실시자 ${education.instructorName}`].filter(Boolean).join(" · ")}
          canSign={canSign}
          onSign={() => setSignOpen(true)}
          canEdit={canWrite}
          onEdit={onEdit}
          menu={split}
        >
          <SignablePreview
        guard={guard}
        fit="page" canSign={canSign} deps={education} onSign={(target, image) => signRoutine(education.id, target, image).then(() => undefined)}>
        <EducationContinuousSheet education={education} />
      </SignablePreview>
        </DocPane>
      <EducationSignPopup
        education={education}
        guard={guard}
        open={signOpen}
        onClose={() => setSignOpen(false)}
        onSign={(target, image) => signRoutine(education.id, target, image).then(() => undefined)}
      />
        <EducationSheet education={education} />
      </>
    );

  return (
    <div className="space-y-4">
      <PhoneDocHead title={education.title || "제목 없음"} meta={`${education.date?.replaceAll("-", ".") || "일자 미입력"} · ${education.startTime}~${education.endTime}`} locked={education.locked} tab={tab} onTab={setTab} />

      <div className="no-print hidden flex-wrap md:flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="icon-sm" onClick={onBack} aria-label="목록으로">
            <ArrowLeft />
          </Button>
          <div>
            <div className="font-heading text-lg leading-snug font-extrabold break-keep">교육일지 미리보기</div>
            <p className="mt-1 flex flex-wrap items-center gap-1.5 text-sm text-muted-foreground">
              {education.date || "일자 미입력"} {education.startTime}~{education.endTime}
              <Badge variant="outline">
                서명 {signed}/{education.attendees.length}
              </Badge>
              {educationFullySigned(education) && (
                <Badge className="bg-[#ddf6ec] text-[#0a6b4b]">서명 완료</Badge>
              )}
            </p>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            onClick={() => setSignOpen(true)}
            disabled={!canSign}
            title={canSign ? "참석자 서명을 받습니다" : "서명 권한이 없거나 잠긴 문서입니다"}
          >
            <Signature className="size-3.5" /> 서명하기
          </Button>
          <Button variant="outline" onClick={() => printDoc()} aria-label="인쇄" title="인쇄"><Printer />인쇄</Button>
          <Button
            variant="outline"
            onClick={onEdit}
            disabled={!canWrite}
            title={canWrite ? "작성화면에서 고칩니다" : "수정 권한이 없습니다"}
          >
            <Pencil className="size-3.5" /> 수정
          </Button>
        </div>
      </div>

      <EducationSignPopup
        education={education}
        guard={guard}
        open={signOpen}
        onClose={() => setSignOpen(false)}
        onSign={(target, image) => signRoutine(education.id, target, image).then(() => undefined)}
      />

      {/* 화면 미리보기는 쪽을 나누지 않고 이어서 보여준다 */}
      {/* 문서 위 서명 — 서명 칸을 눌러 바로 서명, PC는 오른쪽에 서명 현황 */}
      {phone && tab === "summary" ? <EducationSummary guard={guard} education={education} canSign={canSign} onSign={(target, image) => signRoutine(education.id, target, image).then(() => undefined)} /> : <SignablePreview guard={guard} canSign={canSign} deps={education} onSign={(target, image) => signRoutine(education.id, target, image).then(() => undefined)}>
        <EducationContinuousSheet education={education} />
      </SignablePreview>}

      <PhoneDocBar canEdit={canWrite} onEdit={onEdit} canSign={canSign} onSign={() => setSignOpen(true)} />

      {/* 실제 인쇄물 — 평소에는 화면 밖에 숨어 있다가 인쇄할 때만 나타난다 */}
      <EducationSheet education={education} />
    </div>
  );
}
