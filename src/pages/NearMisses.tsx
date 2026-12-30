/**
 * 의견청취 › 아차사고(2026-11-21) — 근로자가 게스트로 접속해 아차사고·개선요청을 제보한다.
 * 항목: 요청일자 · 접수번호 · 요청인(소속·직급·성명·서명) · 개선요청 위치 · 개선분야(체크) · 현재상황 · 현장사진(개선 전·후).
 * 관리자는 처리 상태(접수/검토중/조치완료)를 바꾸고 삭제할 수 있다.
 */
import * as React from "react";
import { ArrowDown, ArrowLeft, FileText, Heart, RefreshCw, Trash2, TriangleAlert } from "lucide-react";
import {
  Button,
  Card,
  CardContent,
  Checkbox,
  EmptyState,
  Input,
  Label,
  Select,
  Textarea,
} from "@/components/ui";
import { PhotoSlot, PhotoThumb } from "@/components/photo";
import { SignatureField } from "@/components/signature";
import { deleteNearMiss, listNearMisses, putNearMiss } from "@/lib/db";
import { IMPROVE_AREAS, RANKS, emptyNearMiss, hasResult, improveAreasOf, isDone, isImprove, isNearMiss, nearMissPhotos, today, type NearMiss } from "@/lib/nearMiss";
import { NearMissSheet } from "@/print/NearMissSheet";
import { nextDocNo } from "@/lib/types";
import { cn, scrollPageTop } from "@/lib/utils";
import { NewFab } from "@/components/phoneList";
import { FilterPills, PageHead, PhoneHeadActions, useDetailHead } from "@/components/pageHead";
import { useStore } from "@/store";
import { FilterButton } from "@/components/filterToggle";
import { DoneBack } from "@/components/doneCard";
import { HeartButton, useHearts, type HeartState } from "@/components/heart";
import { sharePdf } from "@/lib/printDoc";


export function NearMissesPage({ openId, startNew, onOpen }: { openId: string | null; /** 휴대폰 "제보"에서 바로 새 제보 쓰기 */ startNew?: boolean; onOpen: (id: string | null) => void }) {
  const { identity, canStopWork, settings } = useStore();
  processOrder = (settings.processes ?? []).map((x) => (x || "").trim()).filter(Boolean);
  const isAdmin = identity.role === "admin";
  const [list, setList] = React.useState<NearMiss[] | null>(null);
  const [error, setError] = React.useState("");
  const [draft, setDraft] = React.useState<NearMiss | null>(null);
  const [q, setQ] = React.useState("");
  const [editId, setEditId] = React.useState<string | null>(null);
  const [showFilter, setShowFilter] = React.useState(false);
  const [fSt, setFSt] = React.useState("");
  const hearts = useHearts();
  /** 관리자 — 하트 많은 순(조치할 것 먼저). 처음에는 최신순 */
  const [byHeart, setByHeart] = React.useState(false);

  const load = React.useCallback(() => {
    listNearMisses()
      .then((xs) => setList(xs))
      .catch((e) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  React.useEffect(load, [load]);
  /* 접수번호가 목록에 이어 붙으므로 목록을 받은 뒤에 연다. 목록을 못 받으면 열지 않는다 */
  const started = React.useRef(false);
  React.useEffect(() => {
    if (!startNew || started.current || !list || !canStopWork) return;
    started.current = true;
    setDraft(emptyNearMiss(nextDocNo(list)));
  }, [startNew, list, canStopWork]);

  const current = list?.find((v) => v.id === openId) ?? null;
  if (draft) return <NearMissForm value={draft} isNew canEdit={canStopWork} isAdmin={isAdmin} onDone={(saved) => { setDraft(null); if (saved) load(); }} />;
  // 등록된 건은 먼저 완성본(인쇄 서식)으로 보여 준다(2026-12-04) — [편집]을 눌러야 입력 화면
  if (openId && current && editId !== current.id)
    return <NearMissView value={current} hearts={hearts} canEdit={canStopWork} onBack={() => onOpen(null)} onEdit={() => setEditId(current.id)} />;
  if (openId && current)
    return <NearMissForm value={current} canEdit={canStopWork} isAdmin={isAdmin} onDone={(saved) => { setEditId(null); if (saved) load(); }} onDelete={async () => { await deleteNearMiss(current.id); onOpen(null); load(); }} />;

  const sortButton = isAdmin && (
    <Button variant={byHeart ? "default" : "outline"} size="icon-lg" className="w-auto! gap-0.5 px-2.5" aria-pressed={byHeart} aria-label="하트 많은 순" onClick={() => setByHeart((x) => !x)}><Heart className="fill-current" /><ArrowDown className="size-4!" /></Button>
  );
  const tools = <>{sortButton}<FilterButton open={showFilter} onToggle={() => setShowFilter((v) => !v)} active={!!q} /></>;
  const query = q.trim().toLowerCase();
  const rows = [...(list ?? [])]
    .sort((a, b) => (byHeart ? Number(isDone(a)) - Number(isDone(b)) || hearts.count(b.id) - hearts.count(a.id) : 0) || (b.date || "").localeCompare(a.date || "") || (b.no || "").localeCompare(a.no || "", "ko", { numeric: true }))
    .filter((v) => !fSt || (v.status ?? "접수") === fSt)
    .filter((v) => !query || [v.no, v.dept, v.name, v.location, v.situation, ...(v.fields ?? [])].some((t) => (t || "").toLowerCase().includes(query)));

  return (
    <div className="space-y-4">
      <PageHead desc="사고가 날 뻔한 순간이나 고칠 곳을 알립니다." className="max-md:hidden">
        {showFilter && <Input className="min-w-0 flex-1 md:w-60 md:flex-none" placeholder="검색…" title="접수번호·이름·위치·내용 검색" value={q} onChange={(e) => setQ(e.target.value)} />}
        {tools}
        {canStopWork && <Button onClick={() => setDraft(emptyNearMiss(nextDocNo(list ?? [])))}>새 제보</Button>}
      </PageHead>
      <PhoneHeadActions>{tools}</PhoneHeadActions>
      {error && <p className="text-sm text-destructive">불러오지 못했습니다: {error}</p>}
      {(list?.length ?? 0) > 0 && (
        // 휴대폰은 네 칸을 한 줄에 맞춰 잘리지 않게, PC는 제목 아래 한 줄로
        <FilterPills
          className="max-md:grid max-md:grid-cols-4 max-md:[&>button]:px-1"
          value={fSt}
          onChange={setFSt}
          items={[{ key: "", label: "전체", count: list!.length }, ...([["접수", "접수"], ["검토중", "검토"], ["조치완료", "완료"]] as const).map(([st, label]) => ({ key: st as string, label, count: list!.filter((x) => (x.status ?? "접수") === st).length }))]}
        />
      )}
      {showFilter && <Input type="search" className="md:hidden" placeholder="접수번호·이름·위치·내용 검색" value={q} onChange={(e) => setQ(e.target.value)} />}
      {list === null ? (
        <p className="p-6 text-center text-sm text-muted-foreground">불러오는 중…</p>
      ) : rows.length === 0 ? (
        <EmptyState icon={<TriangleAlert className="size-8 text-muted-foreground" />}>
          {list.length ? "검색 결과가 없습니다." : "아직 제보된 아차사고가 없습니다. 위험했던 순간이나 개선이 필요한 곳을 알려 주세요."}
        </EmptyState>
      ) : (
        <NearMissList rows={rows} hearts={hearts} onOpen={(id) => onOpen(id)} />
      )}
      <NewFab label="새 제보" disabled={!canStopWork} onClick={() => setDraft(emptyNearMiss(nextDocNo(list ?? [])))} />
    </div>
  );
}

function NearMissForm({
  value,
  isNew,
  canEdit,
  isAdmin,
  onDone,
  onDelete,
}: {
  value: NearMiss;
  isNew?: boolean;
  canEdit: boolean;
  isAdmin: boolean;
  onDone: (saved: boolean) => void;
  onDelete?: () => Promise<void>;
}) {
  const [v, setV] = React.useState<NearMiss>(value);
  useDetailHead();
  const [busy, setBusy] = React.useState(false);
  const [err, setErr] = React.useState("");
  const set = (patch: Partial<NearMiss>) => setV((x) => ({ ...x, ...patch }));
  const disabled = !canEdit;
  const { settings, assessments } = useStore();
  // 위치 — 위험성평가 공정명(설정 목록 + 평가표에 쓰인 공정명)
  const places = React.useMemo(() => [...new Set([...(settings.processes ?? []), ...assessments.map((a) => a.process)].map((x) => (x || "").trim()).filter(Boolean))], [settings.processes, assessments]);
  const near = isNearMiss(v), improve = isImprove(v);
  const setKind = (k: "아차사고" | "개선", on: boolean) => {
    const rest = v.fields.filter((f) => f !== k && (k === "개선" ? !f.endsWith("개선") : true));
    if (k === "아차사고") return set({ fields: on ? ["아차사고", ...rest] : rest });
    set({ fields: on ? [...rest, "개선"] : rest });
  };
  const toggleArea = (a: string, on: boolean) => {
    const f = v.fields.filter((x) => x !== `${a}개선` && x !== "개선");
    const next = on ? [...f, `${a}개선`] : f;
    set({ fields: improveAreasOf({ fields: next }).length ? next : [...next, "개선"] });
  };

  const missing = [
    !v.date && "요청일자",
    !v.dept.trim() && "소속",
    !v.name.trim() && "성명",
    !v.location.trim() && "위치",
    !near && !improve && "아차사고/개선 구분",
    !v.situation.trim() && "현재상황",
  ].filter(Boolean) as string[];

  const submit = async () => {
    if (missing.length) return setErr(`다음 항목을 채워 주세요: ${missing.join(", ")}`);
    setBusy(true);
    setErr("");
    try {
      await putNearMiss({ ...v, facility: v.dept, process: v.location, updatedAt: Date.now() });
      onDone(true);
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <div className="flex items-center gap-2">
        <Button variant="ghost" size="sm" onClick={() => onDone(false)}>
          <ArrowLeft className="size-4" /> 목록
        </Button>
        <h2 className="text-lg font-semibold">{isNew ? "아차사고/개선 제보" : `아차사고/개선 제보 ${v.no}`}</h2>
        <div className="flex-1" />

        {!isNew && isAdmin && onDelete && (
          <Button variant="destructive" size="sm" onClick={async () => { if (confirm("이 제보를 삭제합니다. 되돌릴 수 없습니다.")) await onDelete(); }}>
            <Trash2 className="size-4" /> 삭제
          </Button>
        )}
      </div>

      <Card>
        <CardContent className="space-y-5 p-5">
          {/* 구분 — 맨 위(2026-12-04): 아차사고 / 개선(분야 선택) */}
          <div className="grid gap-1.5">
            <Label>구분 * <span className="font-normal text-muted-foreground">(둘 다 고를 수 있습니다)</span></Label>
            <div className="flex flex-wrap gap-x-5 gap-y-2">
              {(["아차사고", "개선"] as const).map((k) => (
                <label key={k} className="flex cursor-pointer items-center gap-2 text-sm">
                  <Checkbox checked={k === "아차사고" ? near : improve} disabled={disabled} onChange={(e) => setKind(k, e.target.checked)} />
                  {k}
                </label>
              ))}
            </div>
            {improve && (
              <div className="ml-6 flex flex-wrap gap-x-4 gap-y-2 rounded-xl bg-muted/50 px-3 py-2">
                <span className="text-xs text-muted-foreground">개선 분야</span>
                {IMPROVE_AREAS.map((a) => (
                  <label key={a} className="flex cursor-pointer items-center gap-2 text-sm">
                    <Checkbox checked={v.fields.includes(`${a}개선`)} disabled={disabled} onChange={(e) => toggleArea(a, e.target.checked)} />
                    {a}
                  </label>
                ))}
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="grid gap-1.5">
              <Label>요청일자 *</Label>
              <Input type="date" value={v.date} disabled={disabled} onChange={(e) => set({ date: e.target.value })} />
            </div>
            <div className="grid gap-1.5">
              <Label>접수번호</Label>
              <Input value={v.no} readOnly className="bg-muted/60" title="자동으로 붙습니다" />
            </div>
          </div>

          <section className="space-y-2">
            <h3 className="text-sm font-semibold">요청인</h3>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="grid gap-1.5">
                <Label>소속 *</Label>
                <Input value={v.dept} disabled={disabled} placeholder="용인사업소" onChange={(e) => set({ dept: e.target.value })} />
              </div>
              <div className="grid gap-1.5">
                <Label>직급</Label>
                <Select value={v.rank} disabled={disabled} onChange={(e) => set({ rank: e.target.value })}>
                  <option value="">선택</option>
                  {[...RANKS, ...(v.rank && !(RANKS as readonly string[]).includes(v.rank) ? [v.rank] : [])].map((r) => <option key={r} value={r}>{r}</option>)}
                </Select>
              </div>
              <div className="grid gap-1.5">
                <Label>성명 *</Label>
                <Input value={v.name} disabled={disabled} placeholder="이름" onChange={(e) => set({ name: e.target.value })} />
              </div>
            </div>
            {/* 서명 칸은 작게(2026-12-04) — 높이를 정해 두지 않으면 서명 그림 크기만큼 늘어난다 */}
            <div className="h-28 w-full">
              <SignatureField label="요청인 서명" signId={v.sign} who={v.name} disabled={disabled} onChange={(id) => set({ sign: id })} />
            </div>
          </section>

          <div className="grid gap-1.5">
            <Label>위치 *</Label>
            <Select value={v.location} disabled={disabled} onChange={(e) => set({ location: e.target.value })}>
              <option value="">공정 선택</option>
              {[...places, ...(v.location && !places.includes(v.location) ? [v.location] : [])].map((x) => <option key={x} value={x}>{x}</option>)}
            </Select>
          </div>

          <div className="grid gap-1.5">
            <Label>현재상황 *</Label>
            <Textarea rows={5} value={v.situation} disabled={disabled} placeholder={near ? "어떤 위험이 있었고 사고가 날 뻔한 상황을 적어 주세요." : "어떤 위험이 있었는지, 무엇을 개선해야 하는지 적어 주세요."} onChange={(e) => set({ situation: e.target.value })} />
          </div>

          <div className="grid gap-1.5">
            <Label>현장사진</Label>
            {/* 최대 4장(2026-12-22) — 휴대폰 2열, PC 4열 */}
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
              <PhotoSlot label={near ? "" : "개선 전"} photoId={v.beforePhoto} disabled={disabled} onChange={(id) => set({ beforePhoto: id })} />
              <PhotoSlot label={near ? "" : "개선 후"} photoId={v.afterPhoto} disabled={disabled} onChange={(id) => set({ afterPhoto: id })} />
              {[0, 1].map((k) => (
                <PhotoSlot key={k} label={near ? "" : "추가 사진"} photoId={v.morePhotos?.[k]} disabled={disabled}
                  onChange={(id) => { const m = [v.morePhotos?.[0] ?? "", v.morePhotos?.[1] ?? ""]; m[k] = id ?? ""; set({ morePhotos: m.filter(Boolean) }); }} />
              ))}
            </div>
          </div>

          {isAdmin && !isNew && (
            <div className="grid gap-1.5 sm:max-w-xs">
              <Label>처리 상태</Label>
              <Select
                value={v.status ?? "접수"}
                onChange={(e) => {
                  const status = e.target.value as NearMiss["status"];
                  // 지금 조치완료로 바꾸면 오늘 날짜와 담당자를 미리 채운다(예전에 완료한 제보의 빈 날짜는 건드리지 않는다)
                  set(status === "조치완료" && !isDone(value) ? { status, doneDate: today(), doneBy: v.doneBy || settings.profile.name } : { status });
                }}
              >
                <option value="접수">접수</option>
                <option value="검토중">검토중</option>
                <option value="조치완료">조치완료</option>
              </Select>
            </div>
          )}

          {isAdmin && !isNew && isDone(v) && (
            <fieldset className="space-y-3 rounded-2xl bg-soft p-4">
              <legend className="float-left mb-3 w-full text-sm font-bold">조치 결과 <span className="font-normal text-muted-foreground">(목록에서 카드를 뒤집으면 보입니다)</span></legend>
              <div className="clear-both grid gap-3 sm:grid-cols-2">
                <div className="grid gap-1.5"><Label htmlFor="nm-done-date">조치완료일</Label><Input id="nm-done-date" type="date" value={v.doneDate ?? ""} onChange={(e) => set({ doneDate: e.target.value || undefined })} /></div>
                <div className="grid gap-1.5"><Label htmlFor="nm-done-by">조치 담당자</Label><Input id="nm-done-by" value={v.doneBy ?? ""} placeholder="이름" onChange={(e) => set({ doneBy: e.target.value })} /></div>
              </div>
              <div className="grid gap-1.5"><Label htmlFor="nm-done-note">조치 내용</Label><Textarea id="nm-done-note" value={v.doneNote ?? ""} placeholder="무엇을 어떻게 고쳤는지 적어 주세요." onChange={(e) => set({ doneNote: e.target.value })} /></div>
              {near ? (
                <div className="max-w-60"><PhotoSlot label="조치 후 사진" photoId={v.donePhoto} disabled={disabled} onChange={(id) => set({ donePhoto: id })} /></div>
              ) : (
                <p className="text-sm text-muted-foreground">전후 비교에는 위의 '개선 전'·'개선 후' 사진을 씁니다.</p>
              )}
            </fieldset>
          )}

          {err && <p className="text-sm text-destructive">{err}</p>}
          {canEdit && (
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={() => onDone(false)}>취소</Button>
              <Button disabled={busy} onClick={() => void submit()}>{isNew ? "제보하기" : "저장"}</Button>
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

/** 완성본 보기 — 인쇄 서식을 화면에 그대로. PDF는 인쇄 창에서 'PDF로 저장' */
/** 휴대폰인가(768px 미만) — 완성본을 휴대폰에서는 카드로, PC에서는 인쇄 서식으로 보여 준다 */
function useIsMobile() {
  const q = "(max-width: 767.98px)";
  const [m, setM] = React.useState(() => typeof window !== "undefined" && window.matchMedia(q).matches);
  React.useEffect(() => { const mq = window.matchMedia(q); const on = () => setM(mq.matches); mq.addEventListener("change", on); return () => mq.removeEventListener("change", on); }, []);
  return m;
}

/** 완성본 보기 — PC는 인쇄 서식 그대로, 휴대폰은 카드(2026-12-04). PDF는 어느 쪽이든 인쇄 서식으로 나간다 */
function NearMissView({ value, hearts, canEdit, onBack, onEdit }: { value: NearMiss; hearts: HeartState; canEdit: boolean; onBack: () => void; onEdit: () => void }) {
  const mobile = useIsMobile();
  useDetailHead();
  const near = isNearMiss(value), areas = improveAreasOf(value);
  const st = value.status ?? "접수";
  // PDF는 인쇄 창 대신 파일로 바로 만든다(2026-12-04, 다른 화면과 같은 lib/printDoc)
  const stTone = { 접수: "bg-muted text-foreground", 검토중: "bg-amber-500/15 text-amber-700", 조치완료: "bg-series-1/10 text-series-1" }[st];
  return (
    <div className="space-y-3">
      <div className="no-print flex flex-nowrap items-center gap-2">
        <Button variant="ghost" size="sm" className="shrink-0 px-2" onClick={onBack}>
          <ArrowLeft className="size-4" /> 목록
        </Button>
        <h2 className="min-w-0 truncate text-base font-semibold sm:text-lg">{mobile ? value.no : `아차사고/개선 제보 ${value.no}`}</h2>
        <div className="flex-1" />
        <HeartButton id={value.id} hearts={hearts} />
        <Button variant="outline" size="icon" className="shrink-0" title="PDF 파일로 받기" aria-label="PDF" onClick={() => sharePdf(value.no || value.date)}>
          <FileText className="size-4" />
        </Button>
        {canEdit && <Button size="sm" className="shrink-0" onClick={onEdit}>편집</Button>}
      </div>
      {mobile && (
        // 하나짜리 카드(2026-12-04) — 머리(색 띠) 아래로 상황 · 사진 · 요청인을 구분선으로 잇는다
        <article className="no-print overflow-hidden rounded-2xl bg-card shadow-sm ring-1 ring-foreground/5">
          <header className={cn("p-4 text-white", headTone(value))}>
            <div className="flex flex-wrap items-center gap-1.5">
              {near && <span className="rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">아차사고</span>}
              {isImprove(value) && <span className="rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">개선{areas.length ? ` · ${areas.join(", ")}` : ""}</span>}
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-xs font-semibold", stTone)}>{st}</span>
            </div>
            <div className="mt-3 text-xs opacity-80">위치</div>
            <div className="text-xl font-bold leading-tight">{value.location || "-"}</div>
            <div className="mt-2 text-xs opacity-90">{value.date} · 접수 {value.no}</div>
          </header>
          <div className="divide-y divide-foreground/5">
            <section className="p-4">
              <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">{near ? "사고가 날 뻔한 상황" : "현재상황"}</h3>
              <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{value.situation || "-"}</p>
            </section>
            {nearMissPhotos(value).length > 0 && (
              <section className="p-4">
                <h3 className="mb-2 text-xs font-semibold text-muted-foreground">현장사진</h3>
                <div className="grid grid-cols-2 gap-2">
                  {nearMissPhotos(value).map(([id, cap]) => (
                    <figure key={id} className="overflow-hidden rounded-xl bg-muted">
                      <PhotoThumb id={id} className="aspect-square size-full rounded-none" />
                      {cap && <figcaption className="py-1 text-center text-xs text-muted-foreground">{cap}</figcaption>}
                    </figure>
                  ))}
                </div>
              </section>
            )}
            {isDone(value) && (value.doneNote?.trim() || value.doneDate) && (
              <section className="p-4">
                <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">조치 결과{value.doneDate ? ` · ${value.doneDate}` : ""}{value.doneBy ? ` · ${value.doneBy}` : ""}</h3>
                {value.doneNote?.trim() && <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{value.doneNote}</p>}
              </section>
            )}
            <section className="flex items-center gap-3 p-4">
              <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{(value.name || "?").slice(0, 1)}</div>
              <div className="min-w-0 flex-1">
                <div className="text-xs text-muted-foreground">요청인</div>
                <div className="font-medium">{value.name || "-"}{value.rank ? <span className="ml-1 text-sm text-muted-foreground">{value.rank}</span> : null}<span className="ml-1.5 text-xs text-muted-foreground">{value.dept}</span></div>
              </div>
              {value.sign && <PhotoThumb id={value.sign} className="h-10 w-20 rounded-md bg-white object-contain" />}
            </section>
          </div>
        </article>
      )}
      {/* PC는 인쇄 서식을 화면에 그대로. 휴대폰에선 화면엔 숨기고 PDF(인쇄)로만 나간다 */}
      <div className={mobile ? "" : "screen-preview rounded-2xl"}>
        <NearMissSheet value={value} />
      </div>
    </div>
  );
}

/* 아차사고 목록 — 작은 사진 · 내용 · 하트 세 칸(2026-12-30, 시안 3안). 휴대폰 1열, PC 2~3열
   누르면 그 제보가 맨 위에 펼쳐지고(상황·사진·요청인, 조치 결과가 있으면 뒷면부터) 나머지는 아래에 그대로 이어진다 */
/* 머리 색은 공정(위치)별로(2026-12-22) — 설정의 공정 목록 순서대로 색을 정해 늘 같은 공정은 같은 색. 목록에 없으면 이름으로 정한다 */
const PROCESS_TONES = [
  "from-rose-500 to-orange-500", "from-sky-600 to-cyan-500", "from-emerald-600 to-lime-500", "from-violet-600 to-fuchsia-500",
  "from-amber-500 to-yellow-400", "from-indigo-600 to-blue-500", "from-teal-600 to-emerald-400", "from-pink-600 to-rose-400",
  "from-slate-700 to-slate-500", "from-orange-600 to-amber-400", "from-blue-700 to-sky-400", "from-green-700 to-teal-500",
];
let processOrder: string[] = [];
const toneIndex = (name: string) => {
  const i = processOrder.indexOf(name.trim());
  if (i >= 0) return i % PROCESS_TONES.length;
  let h = 0; for (const ch of name) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return h % PROCESS_TONES.length;
};
const headTone = (v: NearMiss) => `bg-gradient-to-br ${PROCESS_TONES[toneIndex(v.location || "")]}`;
const stToneOf = (st: string) => ({ 접수: "border border-field bg-white text-foreground", 검토중: "bg-[#fff0c7] text-[#6e4400]", 조치완료: "bg-[#ddf5ea] text-[#0a6b4b]" } as Record<string, string>)[st] ?? "bg-white text-foreground";

/** 펼친 카드의 색 머리 */
function NearMissHead({ v }: { v: NearMiss }) {
  const areas = improveAreasOf(v), st = v.status ?? "접수";
  return (
    <header className={cn("p-4 text-white", headTone(v))}>
      <div className="flex flex-wrap items-center gap-1.5">
        {isNearMiss(v) && <span className="shrink-0 rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">아차사고</span>}
        {isImprove(v) && <span className="min-w-0 truncate rounded-full bg-white/25 px-2 py-0.5 text-xs font-semibold">개선{areas.length ? ` · ${areas.join(", ")}` : ""}</span>}
        <span className={cn("ml-auto shrink-0 rounded-full px-2.5 py-0.5 text-xs font-semibold", stToneOf(st))}>{st}</span>
      </div>
      <div className="mt-2.5 text-xs opacity-80">위치</div>
      <div className="truncate text-xl font-bold leading-tight">{v.location || "(위치 없음)"}</div>
      <div className="mt-1.5 truncate text-xs opacity-90">{v.date} · 접수 {v.no}</div>
    </header>
  );
}

/** 12월 29일 — 올해가 아니면 해도 적는다 */
const shortDate = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  return m ? `${m[1] === today().slice(0, 4) ? "" : `${m[1]}년 `}${Number(m[2])}월 ${Number(m[3])}일` : d;
};

/** 목록 한 줄 — 왼쪽 사진, 가운데 내용(누르면 펼침), 오른쪽 끝 하트 */
function NearMissRow({ v, hearts, onPick }: { v: NearMiss; hearts: HeartState; onPick: () => void }) {
  const st = v.status ?? "접수", photo = nearMissPhotos(v)[0]?.[0];
  const chip = "shrink-0 rounded-full px-2 text-[13px] leading-[22px] font-bold whitespace-nowrap";
  return (
    <div className="nm-row flex min-h-26 overflow-hidden rounded-[18px] border bg-card">
      <button type="button" onClick={onPick} className="flex min-w-0 flex-1 text-left hover:bg-muted/50 active:bg-muted">
        <span className="relative w-21 shrink-0 self-stretch bg-muted">
          {photo ? <PhotoThumb id={photo} lazy className="absolute inset-0 size-full rounded-none ring-0" /> : <TriangleAlert aria-hidden className="absolute inset-0 m-auto size-7 text-[#8a979d]" />}
        </span>
        <span className="flex min-w-0 flex-1 flex-col justify-center py-2.5 pl-3">
          <span className="flex flex-wrap gap-1.5">
            {isNearMiss(v) && <span className={cn(chip, "bg-[#ffebd6] text-[#8a3f00]")}>아차사고</span>}
            {isImprove(v) && <span className={cn(chip, "bg-[#e4edfb] text-[#1d4c8f]")}>개선</span>}
            <span className={cn(chip, stToneOf(st), st === "접수" && "leading-5")}>{st}</span>
          </span>
          <b className="mt-1.5 line-clamp-2 text-[15px] leading-[21px] break-keep wrap-anywhere">{v.situation?.trim() || "(내용 없음)"}</b>
          <span className="mt-0.5 flex text-[13px] leading-[19px] text-muted-foreground"><span className="min-w-0 truncate">{v.location || "위치 없음"}</span><span className="shrink-0 whitespace-pre"> · {shortDate(v.date)}</span></span>
        </span>
      </button>
      <HeartButton id={v.id} hearts={hearts} column />
    </div>
  );
}

function NearMissBody({ v, hearts, onOpen, onFlip }: { v: NearMiss; hearts: HeartState; onOpen: () => void; /** 조치 결과가 있으면 뒤집기 */ onFlip?: () => void }) {
  const near = isNearMiss(v);
  return (
    <div className="divide-y divide-foreground/5 bg-card">
      <section className="p-4">
        <h3 className="mb-1.5 text-xs font-semibold text-muted-foreground">{near ? "사고가 날 뻔한 상황" : "현재상황"}</h3>
        <p className="whitespace-pre-wrap text-[15px] leading-relaxed">{v.situation || "-"}</p>
      </section>
      {nearMissPhotos(v).length > 0 && (
        <section className="p-4">
          <h3 className="mb-2 text-xs font-semibold text-muted-foreground">현장사진</h3>
          <div className="grid grid-cols-2 gap-2">
            {nearMissPhotos(v).map(([id, cap]) => (
              <figure key={id} className="overflow-hidden rounded-xl bg-muted">
                <PhotoThumb id={id} className="aspect-square size-full rounded-none" />
                {cap && <figcaption className="py-1 text-center text-xs text-muted-foreground">{cap}</figcaption>}
              </figure>
            ))}
          </div>
        </section>
      )}
      <section className="flex items-center gap-3 p-4">
        <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-muted text-sm font-semibold">{(v.name || "?").slice(0, 1)}</div>
        <div className="min-w-0 flex-1">
          <div className="text-xs text-muted-foreground">요청인</div>
          <div className="font-medium">{v.name || "-"}{v.rank ? <span className="ml-1 text-sm text-muted-foreground">{v.rank}</span> : null}<span className="ml-1.5 text-xs text-muted-foreground">{v.dept}</span></div>
        </div>
        {v.sign && <PhotoThumb id={v.sign} className="h-10 w-20 rounded-md bg-white object-contain" />}
      </section>
      <section className="flex flex-wrap gap-2 p-3">
        <HeartButton id={v.id} hearts={hearts} />
        {onFlip && <Button className="flex-1 px-2" onClick={onFlip}><RefreshCw className="size-4" /> 조치 결과</Button>}
        <Button className="flex-1 px-2" variant="outline" onClick={onOpen}><FileText className="size-4" /> 상세 보기</Button>
      </section>
    </div>
  );
}

function NearMissList({ rows, hearts, onOpen }: { rows: NearMiss[]; hearts: HeartState; onOpen: (id: string) => void }) {
  const [sel, setSel] = React.useState<string | null>(null);
  /** 펼친 카드가 앞면(처음 상황)인가 — 조치 결과가 있는 카드는 뒷면부터 보여 준다 */
  const [front, setFront] = React.useState(false);
  const pick = (id: string | null) => { setSel(id); setFront(false); };
  const picked = rows.find((v) => v.id === sel) ?? null;
  const rest = picked ? rows.filter((v) => v.id !== picked.id) : rows;
  React.useEffect(() => { if (sel) scrollPageTop("smooth"); }, [sel]);
  if (picked) {
    return (
      <div className="space-y-4">
        {/* key가 바뀔 때마다 카드가 한 번 뒤집힌다 */}
        <article key={`${picked.id}-${front}`} className={cn("nm-open mx-auto max-w-2xl overflow-hidden rounded-[22px] shadow-lg ring-1 ring-black/5", hasResult(picked) && "nm-flip")}>
          {hasResult(picked) && !front ? (
            <DoneBack v={picked} tone={headTone(picked)} onClose={() => pick(null)}>
              <div className="flex flex-wrap gap-2">
                <HeartButton id={picked.id} hearts={hearts} />
                <Button className="flex-1 px-2" variant="outline" onClick={() => setFront(true)}><RefreshCw className="size-4" /> 처음 상황</Button>
                <Button className="flex-1 px-2" variant="outline" onClick={() => onOpen(picked.id)}><FileText className="size-4" /> 상세 보기</Button>
              </div>
            </DoneBack>
          ) : (
            <>
              <button type="button" className="block w-full text-left" onClick={() => pick(null)} title="접기"><NearMissHead v={picked} /></button>
              <NearMissBody v={picked} hearts={hearts} onOpen={() => onOpen(picked.id)} onFlip={hasResult(picked) ? () => setFront(false) : undefined} />
            </>
          )}
        </article>
        {rest.length > 0 && (
          <div className="mx-auto max-w-2xl space-y-3 max-md:pb-16">
            {rest.slice(0, 6).map((v) => <NearMissRow key={v.id} v={v} hearts={hearts} onPick={() => pick(v.id)} />)}
            <button type="button" onClick={() => pick(null)} className="min-h-11 w-full text-center text-sm text-muted-foreground">전체 {rows.length}건 보기</button>
          </div>
        )}
      </div>
    );
  }
  return (
    <div className="grid gap-3 max-md:pb-16 md:grid-cols-2 md:gap-4 min-[1800px]:grid-cols-3">
      {rows.map((v) => <NearMissRow key={v.id} v={v} hearts={hearts} onPick={() => pick(v.id)} />)}
    </div>
  );
}
