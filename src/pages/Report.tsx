/** 휴대폰 '제보'(2026-12-24) — 작업중지·아차사고·의견을 한 화면에서 고르고, 최근 들어온 내용을 함께 본다 */
import * as React from "react";
import { ChevronRight, MessageSquareText, OctagonAlert, TriangleAlert } from "lucide-react";
import { HeartButton, useHearts } from "@/components/heart";
import { FoldHead } from "@/components/signGroup";
import { Badge } from "@/components/ui";
import type { ViewKey } from "@/components/shell";
import { listNearMisses } from "@/lib/db";
import { isNearMiss, type NearMiss } from "@/lib/nearMiss";
import { reviewOf } from "@/lib/types";
import { useStore } from "@/store";

const DONE = "bg-[#ddf5ea] text-[#0a6b4b]", WAIT = "bg-[#fbe3e3] text-[#a91f1f]", MID = "bg-[#fff0c7] text-[#7a4b00]", GRAY = "bg-secondary text-foreground";

/** 최근 들어온 내용은 접어 둔 채 시작한다. 펼쳐서 한 건을 보고 돌아오면 펼친 그대로, 새로고침하면 다시 접힌다 */
let recentOpen = false;

export function ReportPage({ onOpen, onNew }: { onOpen: (v: ViewKey, id?: string) => void; onNew: (v: ViewKey) => void }) {
  const { surveys, stopWorks, coreLoading: loading, canSurvey, canStopWork } = useStore();
  const [open, setOpen] = React.useState(recentOpen);
  const [near, setNear] = React.useState<NearMiss[]>([]);
  const hearts = useHearts();
  React.useEffect(() => {
    listNearMisses().then(setNear).catch(() => undefined); // 목록을 못 받아도 제보는 할 수 있다
  }, []);

  const kinds = [
    { v: "stopworks" as const, t: "작업중지 요청", s: "급박한 위험이 있어 작업을 멈출 때", icon: <OctagonAlert />, c: WAIT, ok: canStopWork },
    { v: "nearmiss" as const, t: "아차사고 · 개선요청", s: "사고가 날 뻔했거나 고칠 곳이 있을 때", icon: <TriangleAlert />, c: MID, ok: canStopWork },
    { v: "surveys" as const, t: "위험성평가 의견", s: "평소 위험하다고 느낀 점을 적을 때", icon: <MessageSquareText />, c: DONE, ok: canSurvey },
  ];
  const recent = [
    ...near.map((x) => ({ v: "nearmiss" as const, id: x.id, date: x.date, kind: isNearMiss(x) ? "아차사고" : "개선요청", kc: MID, sub: x.location, title: x.situation, st: x.status ?? "접수", sc: x.status === "조치완료" ? DONE : x.status === "검토중" ? MID : WAIT })),
    ...surveys.map((x) => { const r = reviewOf(x); return { v: "surveys" as const, id: x.id, date: x.date, kind: "의견", kc: DONE, sub: [x.process, x.subProcess].filter(Boolean).join(" · "), title: x.hazard, st: r === "반영" ? "평가표 반영" : r, sc: r === "접수" ? WAIT : r === "검토중" ? MID : GRAY }; }),
    ...stopWorks.map((x) => ({ v: "stopworks" as const, id: x.id, date: x.date, kind: "작업중지", kc: WAIT, sub: x.process, title: x.reason || x.workName, st: x.status, sc: x.status === "중지" ? WAIT : x.status === "조치중" ? MID : GRAY })),
  ].sort((a, b) => (b.date || "").localeCompare(a.date || "")).slice(0, 8);

  return (
    <div className="mx-auto w-full max-w-xl space-y-3">
      <h2 className="text-lg font-extrabold">무엇을 알리시나요?</h2>
      {kinds.map((k) => (
        <button key={k.v} type="button" disabled={!k.ok || loading} onClick={() => onNew(k.v)} className="flex min-h-20 w-full items-center gap-3.5 rounded-2xl bg-card px-3.5 text-left border active:bg-muted disabled:opacity-50">
          <span className={`grid size-12 shrink-0 place-content-center rounded-[14px] [&_svg]:size-[26px] ${k.c}`}>{k.icon}</span>
          <span className="min-w-0 flex-1"><b className="block text-[17px]">{k.t}</b><span className="text-sm text-muted-foreground">{k.ok ? k.s : "제보 권한이 없습니다"}</span></span>
          <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
        </button>
      ))}
      <h2 className="pt-2"><FoldHead label={`최근 들어온 내용${recent.length ? ` ${recent.length}건` : ""}`} open={open} onToggle={() => { recentOpen = !open; setOpen(!open); }} className="min-h-11 rounded-xl text-lg font-extrabold" /></h2>
      {open && recent.length === 0 && <p className="rounded-2xl bg-card p-6 text-center text-sm text-muted-foreground border">{loading ? "불러오는 중…" : "아직 들어온 내용이 없습니다."}</p>}
      {open && recent.map((x) => (
        <div key={x.v + x.id} className="relative">
          <button type="button" onClick={() => onOpen(x.v, x.id)} className="block w-full rounded-2xl bg-card px-4 py-3 text-left border active:bg-muted">
            <span className="flex items-center gap-2">
              <Badge className={x.kc}>{x.kind}</Badge>
              <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{x.sub || x.date}</span>
              <Badge className={x.sc}>{x.st}</Badge>
            </span>
            <span className={x.v === "nearmiss" ? "mt-1.5 flex min-h-10 items-center pr-17" : "mt-1 block"}><b className="line-clamp-2 text-[15px] leading-snug break-keep">{x.title || "(내용 없음)"}</b></span>
          </button>
          {x.v === "nearmiss" && <HeartButton id={x.id} hearts={hearts} small className="absolute! right-3 bottom-3" />}
        </div>
      ))}
      <div className="grid grid-cols-3 gap-2 pt-1">
        {([["stopworks", "작업중지 목록"], ["nearmiss", "아차사고 목록"], ["surveys", "의견 목록"]] as const).map(([v, l]) => (
          <button key={v} type="button" onClick={() => onOpen(v)} className="h-11 rounded-xl border border-field bg-background text-sm font-bold whitespace-nowrap">{l}</button>
        ))}
      </div>
    </div>
  );
}
