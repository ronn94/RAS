/**
 * 고치는 화면 뒤에 숨겨 둔 인쇄 서식은 글자마다 다시 그리지 않는다 — 항목이 많은 평가표는 쪽 나눔을 재느라 입력이 굼떴다.
 * 입력을 멈추고 0.8초 뒤에 따라가고, 인쇄를 시작하는 순간에는 마지막 내용으로 바로 맞춘다.
 */
import * as React from "react";
import { flushSync } from "react-dom";

export function usePrintSettled<T>(value: T, ms = 800): T {
  const [shown, setShown] = React.useState(value);
  const latest = React.useRef(value);
  latest.current = value;
  React.useEffect(() => {
    if (shown === value) return;
    const t = window.setTimeout(() => setShown(value), ms);
    return () => window.clearTimeout(t);
  }, [value, shown, ms]);
  React.useEffect(() => {
    const now = () => flushSync(() => setShown(latest.current));
    window.addEventListener("beforeprint", now);
    return () => window.removeEventListener("beforeprint", now);
  }, []);
  return shown;
}
