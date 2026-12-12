import qrcode from "qrcode-generator";
import * as React from "react";

/** 서류 확인 주소(인쇄물 QR) — 로그인 없이 작업명·날짜·서명 상태만 보는 화면(work-permit 허가서와 같은 방식, 2026-12-12) */
export const checkUrl = (token: string) => `${location.origin}/c?t=${encodeURIComponent(token)}`;

/** QR을 SVG 문자열로 — 인쇄해도 선명하게 칸마다 사각형(경로 하나)으로 그린다 */
export function qrSvg(text: string): string {
  const q = qrcode(0, "M");
  q.addData(text);
  q.make();
  const n = q.getModuleCount();
  let d = "";
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (q.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return `<svg class="qr-svg" viewBox="0 0 ${n} ${n}" xmlns="http://www.w3.org/2000/svg" shape-rendering="crispEdges" aria-label="서류 확인 QR코드"><path d="${d}" fill="#000"/></svg>`;
}

const cache = new Map<string, Promise<string | null>>();
const VIEW_TOKEN = typeof window !== "undefined" && window.location.pathname === "/view/job" ? new URLSearchParams(window.location.search).get("vt") ?? "" : "";
function loadToken(id: string) {
  if (!cache.has(id)) {
    const url = VIEW_TOKEN ? `/api/view/job?vt=${encodeURIComponent(VIEW_TOKEN)}` : `/api/check-token/${encodeURIComponent(id)}`;
    cache.set(id, fetch(url, { credentials: "same-origin", cache: "no-store" }).then((r) => (r.ok ? r.json() : null)).then((d: { token?: string | null; check_token?: string | null } | null) => d?.token ?? d?.check_token ?? null).catch(() => null));
  }
  return cache.get(id)!;
}

/** 작업평가 인쇄물 제목 오른쪽 위 QR — 평가자 서명으로 등록된 문서에만(작성 중에는 없음) */
export function JobQr({ id, registered }: { id: string; registered: boolean }) {
  const [token, setToken] = React.useState<string | null>(null);
  React.useEffect(() => { if (registered && id) void loadToken(id).then(setToken); }, [id, registered]);
  if (!registered || !token) return null;
  return React.createElement("span", { className: "p-qr", title: "찍으면 이 서류의 상태를 확인합니다", dangerouslySetInnerHTML: { __html: qrSvg(checkUrl(token)) } });
}
