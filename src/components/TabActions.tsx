import * as React from "react";
import { createPortal } from "react-dom";

/** 위험성평가 탭 줄 오른쪽 자리(2026-11-30) — 각 목록의 발행·가져오기 버튼을 탭과 같은 행에 띄운다.
    탭 줄이 없으면(상세 화면 등) 제자리에 그대로 그린다 */
export const TAB_ACTIONS_ID = "assess-tab-actions";
export function TabActions({ children }: { children: React.ReactNode }) {
  const [slot, setSlot] = React.useState<HTMLElement | null>(null);
  React.useLayoutEffect(() => setSlot(document.getElementById(TAB_ACTIONS_ID)), []);
  if (slot) return createPortal(children, slot);
  return <div className="flex items-center justify-end gap-2">{children}</div>;
}
