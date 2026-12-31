/** 직원 서명 알림(2026-12-31) — 직원이 자기 기기에서 켜는 줄과, 관리자가 요일·시각·문서를 정하는 칸 */
import * as React from "react";
import { Bell, X } from "lucide-react";
import { Button, Checkbox, Label, Select } from "@/components/ui";
import { isPcSign } from "@/components/signature";
import { listAlertStaff, sendSignAlertNow } from "@/lib/db";
import { needsHomeScreenOnIOS } from "@/lib/push";
import { DAY_NAMES, DAY_ORDER, MAX_TIMES, SIGN_KINDS, SIGN_SPANS, fillSignText, instantText, staffWhen, type SignAlert, type SignAlertText } from "@/lib/signAlert";
import { useStaffPush } from "@/lib/staffPush";
import { cn } from "@/lib/utils";

const LATER = "ras:sign-alert-later";
const later = () => { try { return localStorage.getItem(LATER) === "1"; } catch { return false; } };

/** card: 내 서명함 맨 위의 권유(휴대폰에서 아직 켜지 않은 사람에게만) · 없으면 내 정보의 한 줄 */
export function SignAlertToggle({ card }: { card?: boolean }) {
  const p = useStaffPush();
  const [hide, setHide] = React.useState(later);
  if (!p.ready || !p.on) return null;
  if (card && (p.mine || hide || isPcSign())) return null;
  const ios = needsHomeScreenOnIOS();
  const help = ios ? "아이폰은 공유 버튼에서 ‘홈 화면에 추가’를 누른 뒤, 그 아이콘으로 열어야 켤 수 있습니다."
    : !p.supported ? "이 브라우저에서는 알림을 받을 수 없습니다."
      : p.mine ? `이 기기로 ${p.when} 알려 드립니다.` : `서명할 문서가 남아 있으면 ${p.when} 알려 드립니다.`;
  return (
    <div className={card ? "space-y-2 rounded-2xl border bg-card p-4" : "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3.5 gap-y-1 border-t pt-4"} data-sign-alert>
      <h3 className="flex items-center gap-2 text-[15px] font-bold">{card && <Bell className="size-[18px]" />}{card ? "휴대폰으로 서명 알림 받기" : "서명 알림"}</h3>
      <p className="text-sm break-keep text-muted-foreground">{help}</p>
      {p.error && <p role="alert" className={cn("text-sm font-bold break-keep text-destructive", !card && "col-span-2")}>{p.error}</p>}
      <div className={cn("flex gap-2 empty:hidden", !card && "col-start-2 row-span-2 row-start-1")}>
        {p.supported && !ios && <Button size="lg" variant={p.mine ? "outline" : "default"} disabled={p.busy} onClick={() => void p.toggle()}>{p.busy ? "처리 중…" : p.mine ? "알림 끄기" : "알림 받기"}</Button>}
        {card && <Button size="lg" variant="outline" onClick={() => { try { localStorage.setItem(LATER, "1"); } catch { /* 저장이 막힌 브라우저 */ } setHide(true); }}>닫기</Button>}
      </div>
    </div>
  );
}

const HOURS = Array.from({ length: 24 }, (_, i) => String(i).padStart(2, "0")), MINS = ["00", "10", "20", "30", "40", "50"];
const CHIP = "h-11 rounded-xl border border-field text-[15px] font-bold outline-none focus-visible:ring-3 focus-visible:ring-ring/30 disabled:opacity-50 md:h-10";

/** 관리자 설정 — 고르면 바로 저장된다. 문구는 아래 저장 줄에서 저장한다(children) */
export function SignAlertEditor({ value: v, text, onChange, children }: { value: SignAlert; text: SignAlertText; onChange: (v: SignAlert) => void; children: React.ReactNode }) {
  const [h, setH] = React.useState("08"), [m, setM] = React.useState("30");
  const [names, setNames] = React.useState<string[] | null>(null);
  const [msg, setMsg] = React.useState(""), [busy, setBusy] = React.useState(false);
  React.useEffect(() => { listAlertStaff().then((x) => setNames(x.names)).catch(() => undefined); }, []);
  const time = `${h}:${m}`, full = v.times.length >= MAX_TIMES, none = !SIGN_KINDS.some((k) => v.kinds[k.key]);
  // 즉시 알림만 쓰면 요일·시각은 비워 둘 수 있다
  const only = v.instant && (!v.days.length || !v.times.length);
  const missing = [!only && !v.days.length && "요일", !only && !v.times.length && "시각", none && "문서"].filter(Boolean).join(", ");
  const now = async () => {
    if (!confirm("서명할 문서가 남은 직원에게 지금 알림을 보낼까요?")) return;
    setBusy(true);
    try {
      const r = await sendSignAlertNow();
      setMsg(r.sent ? `${r.sent}대에 보냈습니다.${r.left ? " 남은 기기에는 10분 안에 이어서 보냅니다." : ""}` : "보낸 기기가 없습니다. 알림을 켠 직원에게 남은 서명이 없거나, 기기가 알림을 받지 못했습니다.");
    } catch (e) { setMsg(`보내지 못했습니다: ${(e as Error).message}`); } finally { setBusy(false); }
  };
  return (
    <div className="space-y-5" data-sign-alert-editor>
      <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-muted/40 px-3.5 py-2">
        <Checkbox checked={v.on} onChange={(e) => onChange({ ...v, on: e.target.checked })} />
        <span className="min-w-0"><b className="block text-[15px]">서명 알림 보내기</b><span className="block text-[13px] break-keep text-muted-foreground">{!v.on ? "꺼져 있습니다. 아래에서 정해 두고 켜면 됩니다" : missing ? "켜져 있지만 지금은 보내지 않습니다" : `${staffWhen(v)} 보냅니다`}</span></span>
      </label>
      {v.on && missing && <p role="alert" className="text-sm font-bold text-destructive">아직 고르지 않은 것: {missing}</p>}
      <label className={cn("flex min-h-14 cursor-pointer items-center gap-3 rounded-xl bg-muted/40 px-3.5 py-2", !v.on && "opacity-50")}>
        <Checkbox checked={v.instant} disabled={!v.on} onChange={(e) => onChange({ ...v, instant: e.target.checked })} />
        <span className="min-w-0"><b className="block text-[15px]">새 문서 즉시 알림</b><span className="block text-[13px] break-keep text-muted-foreground">문서가 저장되면 새로 서명할 사람에게 바로 보냅니다. 저장한 본인에게는 가지 않습니다</span></span>
      </label>
      <div className="space-y-2">
        <Label className="block">요일</Label>
        <div className="grid max-w-md grid-cols-7 gap-1.5" role="group" aria-label="보낼 요일">
          {DAY_ORDER.map((d) => { const on = v.days.includes(d); return <button key={d} type="button" aria-pressed={on} aria-label={`${DAY_NAMES[d]}요일`} className={cn(CHIP, on ? "border-primary bg-primary text-primary-foreground" : "bg-background")} onClick={() => onChange({ ...v, days: on ? v.days.filter((x) => x !== d) : [...v.days, d].sort() })}>{DAY_NAMES[d]}</button>; })}
        </div>
      </div>
      <div className="space-y-2">
        <Label className="block">시각</Label>
        {v.times.length > 0 && <div className="flex flex-wrap gap-2">{v.times.map((t) => (
          <span key={t} className="inline-flex h-10 items-center rounded-full bg-secondary pl-3.5 text-[15px] font-bold tabular-nums">{t}<button type="button" aria-label={`${t} 삭제`} className="grid size-10 place-content-center" onClick={() => onChange({ ...v, times: v.times.filter((x) => x !== t) })}><X className="size-4" /></button></span>
        ))}</div>}
        <div className="flex items-center gap-2">
          <Select aria-label="시" value={h} onChange={(e) => setH(e.target.value)}>{HOURS.map((x) => <option key={x} value={x}>{x}시</option>)}</Select>
          <Select aria-label="분" value={m} onChange={(e) => setM(e.target.value)}>{MINS.map((x) => <option key={x} value={x}>{x}분</option>)}</Select>
          <Button variant="outline" size="lg" disabled={full || v.times.includes(time)} onClick={() => onChange({ ...v, times: [...v.times, time].sort() })}>시각 추가</Button>
        </div>
        {full && <p className="text-[13px] text-muted-foreground">하루 {MAX_TIMES}번까지 정할 수 있습니다.</p>}
      </div>
      <div className="space-y-2">
        <Label className="block">대상 문서</Label>
        <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
          {SIGN_KINDS.map((k) => <label key={k.key} className="flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl bg-muted/40 px-3 text-[15px] font-bold"><Checkbox checked={v.kinds[k.key]} onChange={(e) => onChange({ ...v, kinds: { ...v.kinds, [k.key]: e.target.checked } })} />{k.label}</label>)}
        </div>
        <Select aria-label="문서 기간" value={v.span} onChange={(e) => onChange({ ...v, span: Number(e.target.value) })}>{SIGN_SPANS.map((s) => <option key={s.days} value={s.days}>{s.label}</option>)}</Select>
        <p className="text-[13px] break-keep text-muted-foreground">알림에만 적용됩니다. 내 서명함에는 남은 문서가 모두 그대로 보입니다.</p>
      </div>
      {children}
      <div className="max-w-md rounded-2xl border bg-muted/40 p-3.5" aria-label="알림 미리보기">
        <span className="text-xs text-muted-foreground">미리보기</span>
        <b className="mt-1 block text-[15px] break-words">{fillSignText(text.title, "홍길동", 3)}</b>
        <span className="block text-sm break-words">{fillSignText(text.body, "홍길동", 3)}</span>
      </div>
      {v.instant && (() => { const t = instantText("홍길동", "작업평가", "배관 용접 작업"); return (
        <div className="max-w-md rounded-2xl border bg-muted/40 p-3.5" aria-label="즉시 알림 미리보기">
          <span className="text-xs text-muted-foreground">즉시 알림 미리보기</span>
          <b className="mt-1 block text-[15px] break-words">{t.title}</b>
          <span className="block text-sm break-words">{t.body}</span>
        </div>
      ); })()}
      <div className="space-y-2 border-t pt-4">
        <p className="text-sm break-keep"><b>알림을 켠 직원 {names ? `${names.length}명` : "확인 중"}</b>{!!names?.length && <span className="text-muted-foreground"> {names.join(", ")}</span>}</p>
        <p className="text-[13px] break-keep text-muted-foreground">위에서 켜면 직원의 내 서명함과 내 정보에 ‘알림 받기’가 나옵니다. 직원이 휴대폰에서 한 번 눌러야 받습니다.</p>
        <Button variant="outline" size="lg" disabled={!v.on || none || busy || !names?.length} onClick={() => void now()}>{busy ? "보내는 중…" : "지금 보내기"}</Button>
        {msg && <p role="status" className="text-sm">{msg}</p>}
      </div>
    </div>
  );
}
