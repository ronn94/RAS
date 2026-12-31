/**
 * 직원 서명 알림(2026-12-31) — 내 서명함에 문서가 남은 직원의 휴대폰으로 정한 요일·시각에 보낸다.
 * 화면(설정·내 정보)과 서버(worker/signAlert.ts)가 같은 규칙을 쓴다.
 */
export const SIGN_KINDS = [
  { key: "job", label: "작업평가" },
  { key: "tbm", label: "TBM" },
  { key: "education", label: "일일교육" },
  { key: "training", label: "실시서·공람표" },
] as const;
export type SignKind = (typeof SIGN_KINDS)[number]["key"];
/** 최근 며칠 문서까지 셀지(0 = 모두) */
export const SIGN_SPANS = [{ days: 0, label: "모든 문서" }, { days: 7, label: "최근 7일 문서" }, { days: 30, label: "최근 30일 문서" }] as const;
export const DAY_NAMES = ["일", "월", "화", "수", "목", "금", "토"];
/** 화면에서는 월요일부터 */
export const DAY_ORDER = [1, 2, 3, 4, 5, 6, 0];
export const MAX_TIMES = 6;

export type SignAlert = { on: boolean; /** 새 문서가 저장되면 바로 */ instant: boolean; /** 0=일 … 6=토 */ days: number[]; /** "08:30" — 10분 단위 */ times: string[]; kinds: Record<SignKind, boolean>; span: number };
export type SignAlertText = { title: string; body: string };
export const DEFAULT_SIGN_ALERT: SignAlert = { on: false, instant: false, days: [1, 2, 3, 4, 5], times: ["08:30"], kinds: { job: true, tbm: true, education: true, training: true }, span: 0 };
export const DEFAULT_SIGN_TEXT: SignAlertText = { title: "서명할 문서가 있습니다", body: "{이름} 님, 서명할 문서가 {건수}건 남아 있습니다." };

/** 저장된 값이 비었거나 이상해도 쓸 수 있는 모양으로 맞춘다 */
export function cleanSignAlert(v: unknown): SignAlert {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SignAlert>, d = DEFAULT_SIGN_ALERT;
  return {
    on: o.on === true,
    instant: o.instant === true,
    days: Array.isArray(o.days) ? [...new Set(o.days.filter((n) => Number.isInteger(n) && n >= 0 && n <= 6))].sort() : d.days,
    times: Array.isArray(o.times) ? [...new Set(o.times.filter((t) => typeof t === "string" && /^([01]\d|2[0-3]):[0-5]0$/.test(t)))].sort().slice(0, MAX_TIMES) : d.times,
    kinds: Object.fromEntries(SIGN_KINDS.map(({ key }) => [key, typeof o.kinds?.[key] === "boolean" ? o.kinds[key] : true])) as SignAlert["kinds"],
    span: SIGN_SPANS.some((s) => s.days === o.span) ? o.span! : 0,
  };
}
export function cleanSignText(v: unknown): SignAlertText {
  const o = (v && typeof v === "object" ? v : {}) as Partial<SignAlertText>;
  const s = (x: unknown, max: number, or: string) => (typeof x === "string" && x.trim() ? x.trim().slice(0, max) : or);
  return { title: s(o.title, 40, DEFAULT_SIGN_TEXT.title), body: s(o.body, 120, DEFAULT_SIGN_TEXT.body) };
}
export const fillSignText = (t: string, name: string, count: number) => t.replaceAll("{이름}", name).replaceAll("{건수}", String(count));

const kst = (at: number) => new Date(at + 9 * 3600e3).toISOString();
/** 지금(10분 단위) 보낼 차례면 "2026-12-31 08:30", 아니면 빈 문자열 */
export function dueSlot(v: SignAlert, at: number): string {
  const t = kst(at), time = `${t.slice(11, 15)}0`;
  return v.on && v.days.includes(new Date(at + 9 * 3600e3).getUTCDay()) && v.times.includes(time) ? `${t.slice(0, 10)} ${time}` : "";
}
/** 이 날짜부터의 문서를 센다("" = 모두) */
export const spanFrom = (span: number, at: number) => (span ? kst(at - (span - 1) * 86400e3).slice(0, 10) : "");

export function daysText(days: number[]): string {
  const k = [...days].sort().join("");
  return k === "0123456" ? "매일" : k === "12345" ? "평일" : k === "06" ? "주말" : DAY_ORDER.filter((d) => days.includes(d)).map((d) => DAY_NAMES[d]).join("·");
}
/** "평일 08:30, 13:00" */
export const whenText = (v: SignAlert) => (v.days.length && v.times.length ? `${daysText(v.days)} ${v.times.join(", ")}` : "");
/** 직원 안내 — "평일 08:30에, 그리고 새 문서가 저장되면 바로" */
export const staffWhen = (v: SignAlert) => [whenText(v) && `${whenText(v)}에`, v.instant && "새 문서가 저장되면 바로"].filter(Boolean).join(", 그리고 ");
/** 즉시 알림의 문구 */
export const instantText = (name: string, kind: string, title: string): SignAlertText => ({ title: "새 문서에 서명해 주세요", body: `${name} 님, ${kind}${title && title !== kind ? ` '${title.length > 60 ? `${title.slice(0, 60)}…` : title}'` : ""}에 서명이 필요합니다.` });
