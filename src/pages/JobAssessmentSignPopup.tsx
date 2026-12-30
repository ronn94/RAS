/**
 * 작업 위험성평가 — 서명 모아보기 팝업.
 *
 * 미리보기 화면의 '서명하기' 버튼을 누르면 뜬다. 문서 안에서 서명이 필요한 자리를
 * '평가자 → 내부 참여자 → 외부 참여자 → 담당자(이름이 채워진 세부내역 행만) → 승인자'
 * 순서로 한 화면에 모아 보여주고, 이름을 누르면 그 자리에서 서명 캔버스가 펼쳐진다
 * (참여자 단계의 개별 서명 다이얼로그와 달리 팝업 하나 안에서 목록과 서명을 오간다).
 *
 * 승인자는 다른 서명을 기다리지 않고 언제든 서명한다(2026-12-30, 평가자 먼저 규칙을 없앴다).
 */
import * as React from "react";
import { PenLine } from "lucide-react";
import { Button, Dialog, DialogHeader, DialogTitle } from "@/components/ui";
import { SIGN_RULE, type SignGuard } from "@/components/signGuard";
import { InlineSigner } from "@/components/signList";
import { clearSignFailed } from "@/components/signature";
import { usePhotoUrl } from "@/components/photo";
import type { JobAssessment, JobNoSign, JobParticipant, JobRow } from "@/lib/jobAssessment";
import { NoSignLink } from "@/components/noSignDialog";
import { noSignMap } from "@/lib/noSign";
import { cn } from "@/lib/utils";

export function JobAssessmentSignPopup({
  job,
  guard,
  open,
  onClose,
  onSign,
  onNoSign,
}: {
  /** 서명을 받을 수 없는 사람 정리 창을 연다 — 관리자만 */
  onNoSign?: () => void;
  job: JobAssessment;
  guard: SignGuard;
  open: boolean;
  onClose: () => void;
  onSign: (target: string, image: string | null) => Promise<void>;
}) {
  const [expanded, setExpanded] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (!open) setExpanded(null);
  }, [open]);

  const none = noSignMap(job);
  const internal = job.participants.filter((p) => !p.external);
  const external = job.participants.filter((p) => p.external);
  // 담당자 이름이 채워진 행만 — 세부내역에 몇 줄이 있든 이름 없는 행은 서명할 자리가 없다
  const ownerRows = job.rows.filter((r) => r.owner.trim());

  return (
    <Dialog keepOpen open={open} onClose={onClose} className="no-callout max-w-lg sm:max-w-[min(96vw,1600px)] max-h-[96vh]">
      <DialogHeader>
        <DialogTitle>서명하기</DialogTitle>
      </DialogHeader>
      <p className="text-sm break-keep text-muted-foreground">{SIGN_RULE}</p>

      <div className="max-h-[65vh] space-y-4 overflow-auto pr-0.5">
        <Section title="평가자">
          <SignRow
            guard={guard}
            target="evaluator"
            name={job.evaluator}
            emptyHint="2단계에서 평가자 이름부터 채워 주세요"
            sign={job.evaluatorSign}
            expanded={expanded === "evaluator"}
            onToggle={() => setExpanded((k) => (k === "evaluator" ? null : "evaluator"))}
            onSave={async (dataUrl) => {
              await onSign("evaluator", dataUrl);
              setExpanded(null);
            }}
            onClear={() => void onSign("evaluator", null).catch(clearSignFailed)}
          />
        </Section>

        <Section title="내부 참여자">
          {internal.length === 0 ? (
            <Empty />
          ) : (
            internal.map((p) => (
              <ParticipantRow
                key={p.id}
                guard={guard}
                p={p}
                why={none.get(p.id)}
                expanded={expanded === p.id}
                onToggle={() => setExpanded((k) => (k === p.id ? null : p.id))}
                onSave={async (dataUrl) => {
                  await onSign(p.id, dataUrl);
                  setExpanded(null);
                }}
                onClear={() => void onSign(p.id, null).catch(clearSignFailed)}
              />
            ))
          )}
        </Section>

        <Section title="외부 참여자">
          {external.length === 0 ? (
            <Empty />
          ) : (
            external.map((p) => (
              <ParticipantRow
                key={p.id}
                guard={guard}
                p={p}
                why={none.get(p.id)}
                expanded={expanded === p.id}
                onToggle={() => setExpanded((k) => (k === p.id ? null : p.id))}
                onSave={async (dataUrl) => {
                  await onSign(p.id, dataUrl);
                  setExpanded(null);
                }}
                onClear={() => void onSign(p.id, null).catch(clearSignFailed)}
              />
            ))
          )}
        </Section>

        {ownerRows.length > 0 && (
          <Section title="담당자">
            {ownerRows.map((r) => (
              <OwnerRow
                key={r.id}
                guard={guard}
                row={r}
                why={none.get(`row:${r.id}`)}
                expanded={expanded === `row:${r.id}`}
                onToggle={() => setExpanded((k) => (k === `row:${r.id}` ? null : `row:${r.id}`))}
                onSave={async (dataUrl) => {
                  await onSign(`row:${r.id}`, dataUrl);
                  setExpanded(null);
                }}
                onClear={() => void onSign(`row:${r.id}`, null).catch(clearSignFailed)}
              />
            ))}
          </Section>
        )}

        <Section title="승인자">
          <SignRow
            guard={guard}
            target="approver"
            name={job.approvedBy}
            emptyHint="2단계에서 승인자 이름부터 채워 주세요"
            sign={job.approvedBySign}
            expanded={expanded === "approver"}
            onToggle={() => setExpanded((k) => (k === "approver" ? null : "approver"))}
            onSave={async (dataUrl) => {
              await onSign("approver", dataUrl);
              setExpanded(null);
            }}
            onClear={() => void onSign("approver", null).catch(clearSignFailed)}
          />
        </Section>
      </div>

      {onNoSign && <NoSignLink onClick={onNoSign} />}
      <div className="flex justify-end pt-2">
        <Button variant="outline" onClick={onClose}>
          닫기
        </Button>
      </div>
    </Dialog>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <div className="text-xs font-medium text-muted-foreground">{title}</div>
      <div className="space-y-1.5">{children}</div>
    </div>
  );
}

function Empty() {
  return <p className="rounded-xl bg-muted/40 px-3 py-2 text-xs text-muted-foreground">해당 없음</p>;
}

function ParticipantRow({
  guard,
  p,
  why,
  expanded,
  onToggle,
  onSave,
  onClear,
}: {
  guard: SignGuard;
  p: JobParticipant;
  why?: JobNoSign;
  expanded: boolean;
  onToggle: () => void;
  onSave: (dataUrl: string) => Promise<void>;
  onClear: () => void;
}) {
  return (
    <SignRow
      guard={guard}
      target={p.id}
      name={p.name}
      subtitle={why && `서명 없음, ${why.reason}`}
      emptyHint="이름이 비어 있습니다"
      sign={p.sign}
      expanded={expanded}
      onToggle={onToggle}
      onSave={onSave}
      onClear={onClear}
    />
  );
}

/** 세부내역 행의 담당자 한 명 — 이름만으로는 같은 이름이 여러 줄에 나올 수 있어 작업단계를 함께 보여준다 */
function OwnerRow({
  guard,
  row,
  why,
  expanded,
  onToggle,
  onSave,
  onClear,
}: {
  guard: SignGuard;
  row: JobRow;
  why?: JobNoSign;
  expanded: boolean;
  onToggle: () => void;
  onSave: (dataUrl: string) => Promise<void>;
  onClear: () => void;
}) {
  return (
    <SignRow
      guard={guard}
      target={`row:${row.id}`}
      name={row.owner}
      subtitle={[row.stepName, why && `서명 없음, ${why.reason}`].filter(Boolean).join(" · ") || undefined}
      emptyHint="이름이 비어 있습니다"
      sign={row.ownerSign}
      expanded={expanded}
      onToggle={onToggle}
      onSave={onSave}
      onClear={onClear}
    />
  );
}

function SignRow({
  guard,
  target,
  name,
  subtitle,
  emptyHint,
  disabled,
  sign,
  expanded,
  onToggle,
  onSave,
  onClear,
}: {
  guard: SignGuard;
  target: string;
  name: string;
  subtitle?: string;
  emptyHint: string;
  disabled?: boolean;
  sign?: string;
  expanded: boolean;
  onToggle: () => void;
  onSave: (dataUrl: string) => Promise<void>;
  onClear: () => void;
}) {
  const url = usePhotoUrl(sign);
  const noName = !name?.trim();
  // 남의 칸 — 서명은 못 하고, 관리자는 받은 서명을 지울 수만 있다
  const refuse = noName ? null : guard.refuse(target);
  const canClear = !!sign && !guard.clear(target);
  const blocked = noName || (!!refuse && !canClear) || (!!disabled && !canClear);
  const hint = noName ? emptyHint : (refuse ?? undefined);

  return (
    <div className="rounded-xl bg-muted/40">
      <button
        type="button"
        disabled={blocked}
        onClick={onToggle}
        title={hint}
        className={cn(
          "flex w-full items-center gap-2 rounded-xl px-3 py-2 text-left text-sm",
          blocked ? "cursor-not-allowed opacity-60" : "cursor-pointer hover:bg-muted",
        )}
      >
        <span className="flex-1 truncate">
          <span className="font-medium">{name?.trim() || "이름 없음"}</span>
          {subtitle && <span className="ml-1.5 text-xs text-muted-foreground">· {subtitle}</span>}
        </span>
        {url ? (
          <img src={url} alt="" className="h-7 w-14 rounded bg-white object-contain ring-1 ring-foreground/10" />
        ) : (
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <PenLine className="size-3.5" /> {refuse ? "본인만 서명" : blocked ? "서명 불가" : "서명"}
          </span>
        )}
      </button>

      {expanded && (
        <InlineSigner
          who={name}
          locked={refuse}
          onCancel={onToggle}
          onSave={onSave}
          onClear={
            canClear
              ? () => {
                  onClear();
                  onToggle();
                }
              : undefined
          }
        />
      )}
    </div>
  );
}
