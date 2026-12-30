/**
 * 의견청취 › 아차사고(2026-11-21) — 근로자가 게스트로 접속해 아차사고·개선요청을 제보한다.
 * 항목: 요청일자 · 접수번호 · 요청인(소속·직급·성명·서명) · 개선요청 위치 · 개선분야(체크) · 현재상황 · 현장사진(개선 전·후).
 * 관리자는 처리 상태(접수/검토중/조치완료)를 바꾸고 삭제할 수 있다.
 */
import * as React from "react";
import { ArrowDown, ArrowLeft, FileText, Heart, Trash2, TriangleAlert, X } from "lucide-react";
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
import { IMPROVE_AREAS, RANKS, donePair, doneDays, emptyNearMiss, improveAreasOf, isDone, isImprove, isNearMiss, nearMissPhotos, today, type NearMiss } from "@/lib/nearMiss";
import { NearMissSheet } from "@/print/NearMissSheet";
import { nextDocNo } from "@/lib/types";
import { cn } from "@/lib/utils";
import { NewFab } from "@/components/phoneList";
import { FilterPills, PageHead, PhoneHeadActions, useDetailHead, useMedia } from "@/components/pageHead";
import { useStore } from "@/store";
import { FilterButton } from "@/components/filterToggle";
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
              <legend className="float-left mb-3 w-full text-sm font-bold">조치 결과 <span className="font-normal text-muted-foreground">(목록에서 제보를 누르면 보입니다)</span></legend>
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

/* 휴대폰 상세의 머리 색은 공정(위치)별로(2026-12-22) — 설정의 공정 목록 순서대로 색을 정해 늘 같은 공정은 같은 색. 목록에 없으면 이름으로 정한다 */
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
/** 12월 29일 — 올해가 아니면 해도 적는다 */
const shortDate = (d: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(d || "");
  return m ? `${m[1] === today().slice(0, 4) ? "" : `${m[1]}년 `}${Number(m[2])}월 ${Number(m[3])}일` : d;
};

/** 상태 — 색 점과 글자. 색만으로 알리지 않는다 */
function StatusDot({ v }: { v: NearMiss }) {
  const st = v.status ?? "접수";
  const [dot, text] = { 접수: ["bg-[#7a878d]", "text-foreground"], 검토중: ["bg-[#d99a00]", "text-[#6e4400]"], 조치완료: ["bg-[#0a8f63]", "text-[#0a6b4b]"] }[st];
  return <span className={cn("shrink-0 font-bold", text)}><i aria-hidden className={cn("mr-1.5 inline-block size-[9px] rounded-full", dot)} />{st}</span>;
}

/* 아차사고 목록 — 글자만 두 줄(2026-12-30, 시안 '촘촘한 목록' 2안). 카드 없이 얇은 선으로만 나눈다.
   누르면 휴대폰·태블릿은 아래에서 창이 올라오고, 넓은 PC는 오른쪽에 내용이 나온다 */
function NearMissRow({ v, hearts, on, onPick }: { v: NearMiss; hearts: HeartState; /** PC — 오른쪽에 보고 있는 제보 */ on?: boolean; onPick: () => void }) {
  return (
    <li className={cn("nm-row flex min-h-14 border-b", on && "bg-[#e6f8f1]")}>
      <button type="button" onClick={onPick} aria-current={on || undefined} className={cn("flex min-w-0 flex-1 flex-col justify-center py-2 text-left xl:pl-3", !on && "hover:bg-muted/60 active:bg-muted")}>
        <b className="block w-full truncate text-[15px] leading-[21px]">{v.situation?.trim() || "(내용 없음)"}</b>
        <span className="flex w-full text-[13px] leading-[19px] text-muted-foreground"><StatusDot v={v} /><span className="shrink-0 whitespace-pre"> · </span><span className="min-w-0 truncate">{v.location || "위치 없음"}</span><span className="shrink-0 whitespace-pre"> · {shortDate(v.date)}</span></span>
      </button>
      <HeartButton id={v.id} hearts={hearts} column />
    </li>
  );
}

/** 고른 제보의 내용 — 아래 창과 PC 오른쪽 칸이 같이 쓴다 */
function NearMissSummary({ v, hearts, onOpen }: { v: NearMiss; hearts: HeartState; onOpen: () => void }) {
  const pair = isDone(v) ? donePair(v) : null, days = doneDays(v), areas = improveAreasOf(v);
  const photos: [string, string][] = pair ? [[pair[0], "조치 전"], [pair[1], "조치 후"], ...nearMissPhotos(v).filter(([id]) => !pair.includes(id)).map(([id]) => [id, ""] as [string, string])] : nearMissPhotos(v);
  const kind = [isNearMiss(v) && "아차사고", isImprove(v) && `개선${areas.length ? `(${areas.join(", ")})` : ""}`].filter(Boolean).join(" · ");
  const text = v.situation?.trim() || "(내용 없음)";
  return (
    <div className="nm-open space-y-3">
      <p className="flex flex-wrap items-center gap-x-1.5 pr-10 text-sm text-muted-foreground xl:pr-0"><StatusDot v={v} /><span>{[kind, v.location, shortDate(v.date)].filter(Boolean).join(" · ")}</span></p>
      <h2 className={cn("font-bold break-keep wrap-anywhere whitespace-pre-wrap", text.length > 60 ? "text-base leading-relaxed" : "text-lg leading-7")}>{text}</h2>
      {photos.length > 0 && (
        <div className="grid grid-cols-2 gap-2">
          {photos.map(([id, cap]) => (
            <figure key={id} className="relative overflow-hidden rounded-xl bg-muted">
              <PhotoThumb id={id} className="aspect-[4/3] size-full rounded-none ring-0" />
              {cap && <figcaption className="absolute top-1.5 left-1.5 rounded-lg bg-ink px-2 py-0.5 text-xs font-bold text-white">{cap}</figcaption>}
            </figure>
          ))}
        </div>
      )}
      {isDone(v) && v.doneNote?.trim() && <p className="text-[15px] leading-relaxed break-keep wrap-anywhere whitespace-pre-wrap"><b className="text-[#0a6b4b]">이렇게 고쳤습니다</b> {v.doneNote.trim()}</p>}
      <p className="text-sm text-muted-foreground">{[v.name && `제보 ${v.name}`, isDone(v) && v.doneBy?.trim() && `조치 ${v.doneBy.trim()}`, isDone(v) && days !== null && (days === 0 ? "그날 바로 해결" : `${days}일 만에 해결`)].filter(Boolean).join(" · ")}</p>
      <div className="flex gap-2 pt-1">
        <HeartButton id={v.id} hearts={hearts} className="rounded-xl" />
        <Button className="h-11! flex-1" variant="outline" onClick={onOpen}>상세 보기</Button>
      </div>
    </div>
  );
}

/** 아래에서 올라오는 창 — 바깥·닫기·Esc로 닫고, 닫으면 누른 줄로 돌아간다 */
function NearMissSheetPop({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const close = React.useRef(onClose);
  close.current = onClose;
  React.useEffect(() => {
    const from = document.activeElement as HTMLElement | null;
    const key = (e: KeyboardEvent) => e.key === "Escape" && close.current();
    document.addEventListener("keydown", key);
    box.current?.focus();
    return () => { document.removeEventListener("keydown", key); from?.focus({ preventScroll: true }); };
  }, []);
  return (
    <div className="no-print fixed inset-0 z-50 m-0! bg-black/40" onClick={onClose}>
      <div ref={box} tabIndex={-1} role="dialog" aria-modal="true" aria-label="제보 내용" onClick={(e) => e.stopPropagation()}
        className="nm-sheet absolute inset-x-0 bottom-0 mx-auto max-h-[85dvh] max-w-xl overflow-y-auto overscroll-contain rounded-t-[20px] bg-background px-4 pt-5 pb-[calc(16px+env(safe-area-inset-bottom))] outline-none">
        <button type="button" onClick={onClose} aria-label="닫기" className="absolute top-2 right-2 grid size-11 place-content-center rounded-xl active:bg-muted"><X className="size-5" /></button>
        {children}
      </div>
    </div>
  );
}

function NearMissList({ rows, hearts, onOpen }: { rows: NearMiss[]; hearts: HeartState; onOpen: (id: string) => void }) {
  const [sel, setSel] = React.useState<string | null>(null);
  const split = useMedia("(min-width: 1280px)");
  const picked = rows.find((v) => v.id === sel) ?? (split ? rows[0] : null) ?? null;
  const list = <ul className="border-t">{rows.map((v) => <NearMissRow key={v.id} v={v} hearts={hearts} on={split && v.id === picked?.id} onPick={() => setSel(v.id)} />)}</ul>;
  const summary = picked && <NearMissSummary key={picked.id} v={picked} hearts={hearts} onOpen={() => onOpen(picked.id)} />;
  if (split)
    return (
      <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)] items-start gap-8">
        {list}
        {/* 목록이 길어 내려가도 내용은 따라온다 */}
        <section aria-label="제보 내용" className="sticky top-18 max-h-[calc(100dvh-88px)] overflow-y-auto">{summary}</section>
      </div>
    );
  return (
    <>
      {list}
      {picked && <NearMissSheetPop onClose={() => setSel(null)}>{summary}</NearMissSheetPop>}
    </>
  );
}
