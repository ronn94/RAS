import * as React from "react";
import { SignAlertToggle } from "@/components/signAlert";
import { Button, Dialog, DialogHeader, DialogTitle } from "@/components/ui";
import { InlineSigner } from "@/components/signList";
import { isPcSign } from "@/components/signature";
import { isMine, saveMySign, useMySign } from "@/lib/mySign";

/** 서명 창의 '저장된 서명 사용' — 내 이름 칸에서만 나온다. PC에서도 쓸 수 있다 */
export function UseSavedSign({ who, onUse }: { who?: string; onUse: (dataUrl: string) => Promise<void> }) {
  const { name, sign } = useMySign();
  const [busy, setBusy] = React.useState(false);
  if (!sign || !isMine(who, name)) return null;
  const use = async () => {
    setBusy(true);
    try {
      await onUse(sign);
    } catch (e) {
      alert(`서명을 저장하지 못했습니다: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Button size="lg" variant="outline" className="w-full" disabled={busy} onClick={() => void use()}>
      <img src={sign} alt="" className="h-8 max-w-24 object-contain" />
      {busy ? "저장 중…" : "저장된 서명 사용"}
    </Button>
  );
}

/** 내 정보 — 이름·구분과 내 전자서명 등록·변경·삭제 */
export function MyInfoDialog({ role, onClose }: { role: string; onClose: () => void }) {
  const { name, sign, allowed } = useMySign();
  const [pad, setPad] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const pc = isPcSign();
  const remove = async () => {
    if (!confirm("저장된 서명을 삭제할까요? 이미 서명한 문서는 그대로 남습니다.")) return;
    setBusy(true);
    try { await saveMySign(""); } catch (e) { alert((e as Error).message); } finally { setBusy(false); }
  };
  return (
    <Dialog keepOpen={pad} open onClose={onClose} className="no-callout max-h-[96vh] max-w-lg">
      <DialogHeader><DialogTitle>{pad ? "내 서명 등록" : "내 정보"}</DialogTitle></DialogHeader>
      {pad ? (
        <InlineSigner onCancel={() => setPad(false)} onSave={async (v) => { await saveMySign(v); setPad(false); }} />
      ) : (
        <>
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1.5 text-[15px]">
            <dt className="text-muted-foreground">이름</dt><dd className="font-bold">{name}</dd>
            <dt className="text-muted-foreground">구분</dt><dd>{role}</dd>
          </dl>
          <div className="space-y-2">
            <h3 className="text-[15px] font-bold">내 전자서명</h3>
            <div className="grid h-36 place-items-center rounded-xl border bg-white p-3">
              {sign ? <img src={sign} alt="저장된 서명" className="max-h-28 max-w-full object-contain" /> : <span className="text-sm text-muted-foreground">저장된 서명이 없습니다</span>}
            </div>
            <p className="text-sm break-keep text-muted-foreground">
              {!allowed
                ? "직원 비밀번호로 로그인해야 서명을 저장할 수 있습니다."
                : pc
                  ? "서명 등록은 휴대폰이나 태블릿에서 할 수 있습니다."
                  : "저장해 두면 내 이름 칸에 서명할 때 '저장된 서명 사용'으로 바로 넣을 수 있습니다. 다른 기기에서도 같은 서명을 씁니다."}
            </p>
            {/* 버튼은 자기 항목 옆에, 맨 아래에는 닫기만(2026-12-31) */}
            {(sign || (allowed && !pc)) && (
              <div className="flex gap-2 pt-1">
                {allowed && !pc && <Button size="lg" className="flex-1" disabled={busy} onClick={() => setPad(true)}>{sign ? "서명 변경" : "서명 등록"}</Button>}
                {sign && <Button size="lg" variant="outline" className="flex-1 text-destructive hover:text-destructive" disabled={busy} onClick={() => void remove()}>서명 삭제</Button>}
              </div>
            )}
          </div>
          <SignAlertToggle />
          <Button size="lg" variant="outline" className="w-full" onClick={onClose}>닫기</Button>
        </>
      )}
    </Dialog>
  );
}
