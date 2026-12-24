/** 전광판(2026-12-04) — 검정 바탕에 주황 글씨가 왼쪽으로 흐른다. 줄마다 한 문장, 사이에 ■(로그인 공지는 기호 없이 띄어쓰기만).
 *  작업중지권 화면과 로그인 공지에 같이 쓴다. 마우스를 올리면 멈춘다 */
export function Ticker({ text, label, mark = "■" }: { text: string; label?: string; /** 문장 사이 기호 */ mark?: string }) {
  const gap = mark ? `   ${mark}   ` : " ".repeat(10);
  const unit = text.split(/\n+/).map((x) => x.trim()).filter(Boolean).join(gap) + gap;
  // 짧은 문구도 화면 폭을 채우도록 반복한다(끊김 없이 흐르게)
  const t = unit.repeat(Math.max(1, Math.ceil(240 / unit.length)));
  return (
    <div className="sw-ticker no-print" role="marquee" aria-label={label ? `${label}: ${text}` : text}>
      <style>{`.sw-ticker{background:#000;color:#FF8A00;border-radius:12px;overflow:hidden;white-space:nowrap;font-weight:700;font-size:14px;line-height:1;padding:11px 0;box-shadow:inset 0 0 0 1px #222}
.sw-ticker .sw-track{display:inline-flex;animation:sw-scroll 70s linear infinite;text-shadow:0 0 6px rgba(255,138,0,.55)}
.sw-ticker:hover .sw-track{animation-play-state:paused}
.sw-ticker .sw-track span{white-space:pre}
@keyframes sw-scroll{from{transform:translateX(0)}to{transform:translateX(-50%)}}
@media (prefers-reduced-motion:reduce){.sw-ticker .sw-track{animation-duration:240s}}`}</style>
      <div className="sw-track" aria-hidden="true" style={{ animationDuration: `${Math.round(t.length * 0.14)}s` }}>
        <span>{t}</span>
        <span>{t}</span>
      </div>
    </div>
  );
}
