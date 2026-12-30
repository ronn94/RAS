/**
 * '골라 보기'의 조건 계산(2026-12-30) — 작업평가 · TBM 목록이 함께 쓴다.
 * 고른 조건을 모두 만족하는 문서만 남기고, 버튼마다 '다른 조건은 그대로 두고 이 버튼을 눌렀을 때 나올 건수'를 단다.
 */
import type { PhoneFilter } from "@/components/phoneList";

export type PickRule<T> = Omit<PhoneFilter, "options"> & {
  /** 그 문서가 드는 버튼 — 위험요인처럼 여러 개일 수 있다 */
  of: (v: T) => string | string[];
  options: { value: string; label: string; name?: string }[];
};

export function pickFilters<T>(list: T[], rules: PickRule<T>[]): { items: T[]; filters: PhoneFilter[] } {
  const fits = (r: PickRule<T>, v: T, value: string) => { const x = r.of(v); return Array.isArray(x) ? x.includes(value) : x === value; };
  const passes = (v: T, except?: PickRule<T>) => rules.every((r) => r === except || !r.value || fits(r, v, r.value));
  return {
    items: list.filter((v) => passes(v)),
    filters: rules.map(({ of: _of, ...f }, i) => {
      const rest = list.filter((v) => passes(v, rules[i]));
      return { ...f, options: f.options.map((o) => ({ ...o, count: rest.filter((v) => fits(rules[i], v, o.value)).length })) };
    }),
  };
}
