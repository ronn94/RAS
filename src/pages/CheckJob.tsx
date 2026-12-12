import * as React from "react";

/** 작업평가 서류 확인(인쇄물 QR, 2026-12-12) — 로그인 없이 작업명·날짜·부서·서명 상태만. 전체 문서는 짧은 보기 토큰으로 읽기 전용 화면 */
type Info = { id: string; title: string; date: string; team: string; evalType: string; category: string; evaluated: boolean; approved: boolean; locked: boolean; view_path: string };
export function CheckJobPage() {
  const t = new URLSearchParams(location.search).get("t") ?? "";
  const [info, setInfo] = React.useState<Info | null>(null);
  const [error, setError] = React.useState("");
  React.useEffect(() => {
    fetch(`/api/check?t=${encodeURIComponent(t)}`, { cache: "no-store" })
      .then(async (r) => ({ ok: r.ok, d: await r.json() }))
      .then(({ ok, d }) => (ok ? setInfo(d as Info) : setError((d as { error?: string }).error || "확인할 수 없는 QR코드입니다.")))
      .catch(() => setError("확인하지 못했습니다. 잠시 뒤 다시 찍어 주세요."));
  }, [t]);
  const verdict = !info ? null : info.approved ? { cls: "ok", text: "승인 완료된 작업 위험성평가" } : { cls: "wait", text: "등록됨 · 승인 전" };
  return (
    <div className="check-page"><div className="check-card">
      <div className="check-brand">작업 위험성평가 서류 확인</div>
      {error ? <p className="check-error">{error}</p> : !info ? <p className="check-note">확인 중…</p> : <>
        <div className={`check-verdict ${verdict!.cls}`}>{verdict!.text}</div>
        <dl className="check-dl">
          <div><dt>작업내용</dt><dd>{info.title}</dd></div>
          <div><dt>평가 구분</dt><dd>{info.evalType || "-"}</dd></div>
          <div><dt>작업 분류</dt><dd>{info.category || "-"}</dd></div>
          <div><dt>평가일</dt><dd>{info.date ? info.date.replace(/-/g, ".") : "-"}</dd></div>
          <div><dt>부서</dt><dd>{info.team || "-"}</dd></div>
          <div><dt>서명</dt><dd>{info.evaluated ? "평가자 서명" : "평가자 서명 전"}{info.approved ? " · 승인자 서명" : ""}</dd></div>
        </dl>
        <a className="check-open" href={info.view_path}>전체 서류 보기</a>
        <p className="check-note">이 화면은 서류의 진위와 현재 상태만 보여 줍니다.</p>
      </>}
    </div></div>
  );
}
