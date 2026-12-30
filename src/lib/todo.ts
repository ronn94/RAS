/**
 * 관리자 '처리할 일'(2026-12-30, 시안 1안) — 직원의 내 서명함 자리에 둔다.
 * 빨간 숫자는 관리자가 직접 처리할 것(새로 접수된 제보)만 센다. 직원 서명이 남은 문서는 회색 숫자로 따로 보인다.
 */
import * as React from "react";
import { listNearMisses } from "@/lib/db";
import { jobFullySigned } from "@/lib/jobAssessment";
import { isNearMiss, type NearMiss } from "@/lib/nearMiss";
import { routineFullySigned } from "@/lib/routine";
import { reviewOf } from "@/lib/types";
import { useStore } from "@/store";

export type TodoReport = { view: "nearmiss" | "stopworks" | "surveys"; id: string; kind: string; title: string; place: string; date: string };
export type TodoDocs = { kind: "job" | "tbm" | "education"; label: string; count: number; oldest: string };
export type Todo = { reports: TodoReport[]; docs: TodoDocs[]; loading: boolean; error: boolean };

/** at이 바뀌면(화면 이동 · 문서를 닫음) 아차사고 목록을 다시 받는다 — 이 목록만 store에 없다 */
export function useTodo(on: boolean, at: string): Todo {
  const { stopWorks, surveys, jobAssessments, routines, loading } = useStore();
  const [near, setNear] = React.useState<NearMiss[] | null>(null);
  const [error, setError] = React.useState(false);
  // stopWorks는 새로고침 버튼을 누를 때마다 새로 받으므로, 함께 다시 받는 신호로 쓴다
  React.useEffect(() => {
    if (!on) return;
    let live = true;
    listNearMisses().then((x) => { if (live) { setNear(x); setError(false); } }).catch(() => { if (live) setError(true); });
    return () => { live = false; };
  }, [on, at, stopWorks]);

  return React.useMemo(() => {
    if (!on) return { reports: [], docs: [], loading: false, error: false };
    const reports: TodoReport[] = [
      ...stopWorks.filter((x) => x.status === "중지").map((x) => ({ view: "stopworks" as const, id: x.id, kind: "작업중지권", title: x.reason || x.workName, place: x.process, date: x.date })),
      ...(near ?? []).filter((x) => (x.status ?? "접수") === "접수").map((x) => ({ view: "nearmiss" as const, id: x.id, kind: isNearMiss(x) ? "아차사고" : "개선요청", title: x.situation, place: x.location, date: x.date })),
      ...surveys.filter((x) => reviewOf(x) === "접수").map((x) => ({ view: "surveys" as const, id: x.id, kind: "의견", title: x.hazard, place: x.process, date: x.date })),
    ].sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    const group = (kind: TodoDocs["kind"], label: string, list: { date: string }[]): TodoDocs => ({ kind, label, count: list.length, oldest: list.map((x) => x.date).filter(Boolean).sort()[0] ?? "" });
    const left = routines.filter((v) => !routineFullySigned(v));
    const docs = [
      group("job", "작업평가", jobAssessments.filter((v) => !jobFullySigned(v))),
      group("tbm", "TBM", left.filter((v) => v.kind === "tbm")),
      group("education", "일일교육", left.filter((v) => v.kind === "education")),
    ].filter((x) => x.count > 0);
    return { reports, docs, loading: loading || (!near && !error), error };
  }, [on, near, error, loading, stopWorks, surveys, jobAssessments, routines]);
}
