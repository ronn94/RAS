/** 관리자 '처리할 일'(2026-12-30) — 새로 접수된 제보와 서명이 남은 문서. 관리자로 로그인하면 이 화면부터 연다 */
import * as React from "react";
import { Check, ChevronRight } from "lucide-react";
import type { Todo, TodoDocs, TodoReport } from "@/lib/todo";

const kstDay = (back = 0) => new Date(Date.now() + 9 * 3600e3 - back * 86400e3).toISOString().slice(0, 10);
const dayText = (d: string) => (!d ? "" : d === kstDay() ? "오늘" : d === kstDay(1) ? "어제" : `${d.slice(0, 4) === kstDay().slice(0, 4) ? "" : `${d.slice(0, 4)}년 `}${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일`);

function Group({ title, count, red, children }: { title: string; count: number; red?: boolean; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="flex items-center gap-2 border-b pb-2 text-[15px] font-bold">
        {title}
        <span className={`min-w-6 rounded-full px-1.5 text-center text-[13px] leading-6 font-bold tabular-nums ${red ? "bg-[#D92D2D] text-white" : "bg-secondary"}`}>{count}</span>
      </h2>
      <ul>{children}</ul>
    </section>
  );
}
const Row = ({ title, sub, onClick }: { title: string; sub: string; onClick: () => void }) => (
  <li className="border-b">
    <button type="button" onClick={onClick} className="flex min-h-[60px] w-full items-center gap-3 py-2 text-left outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/30 active:bg-muted">
      <span className="min-w-0 flex-1">
        <b className="line-clamp-2 text-base leading-snug break-keep">{title}</b>
        <span className="mt-0.5 block truncate text-sm text-muted-foreground">{sub}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
    </button>
  </li>
);

export function TodoPage({ todo, onReport, onDocs }: { todo: Todo; onReport: (x: TodoReport) => void; onDocs: (x: TodoDocs) => void }) {
  const { reports, docs, loading, error } = todo;
  const empty = !reports.length && !docs.length;
  return (
    <div className="w-full max-w-5xl space-y-4">
      <h1 className="text-[22px] leading-tight font-extrabold">처리할 일</h1>
      {error && <p role="alert" className="text-sm font-bold text-destructive">아차사고·개선 제보를 불러오지 못했습니다. 새로고침을 눌러 주세요.</p>}
      {empty ? (
        loading ? <p className="py-16 text-center text-sm text-muted-foreground">불러오는 중…</p> : !error && (
          <div className="flex min-h-[50svh] flex-col items-center justify-center gap-2 text-center">
            <span className="mb-1 grid size-16 place-content-center rounded-full bg-primary text-primary-foreground"><Check className="size-8" /></span>
            <b className="text-xl">모두 처리했습니다</b>
            <p className="text-sm break-keep text-muted-foreground">새 제보가 들어오거나 서명이 남은 문서가 생기면 여기에 나옵니다.</p>
          </div>
        )
      ) : (
        <div className="grid items-start gap-6 lg:grid-cols-2 lg:gap-10">
          {reports.length > 0 && (
            <Group title="새로 접수된 제보" count={reports.length} red>
              {reports.map((x) => <Row key={x.view + x.id} title={x.title || "(내용 없음)"} sub={[x.kind, x.place, dayText(x.date)].filter(Boolean).join(" · ")} onClick={() => onReport(x)} />)}
            </Group>
          )}
          {docs.length > 0 && (
            <Group title="서명이 남은 문서" count={docs.reduce((n, x) => n + x.count, 0)}>
              {docs.map((x) => <Row key={x.kind} title={`${x.label} ${x.count}건`} sub={x.oldest ? `가장 오래된 문서 ${dayText(x.oldest)}` : "날짜 없음"} onClick={() => onDocs(x)} />)}
            </Group>
          )}
        </div>
      )}
    </div>
  );
}
