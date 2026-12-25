/**
 * 아차사고·개선요청 제보(2026-11-21) — 의견청취 › 아차사고.
 * 근로자가 게스트로 접속해 직접 제보한다(작업중지권과 같은 'stopwork' 권한).
 * 사진·서명은 다른 서식처럼 R2 사진 id로 담는다(고아 사진 정리에서 반드시 센다 — src/lib/db.ts).
 */
export const NEAR_MISS_FIELDS = ["현장설비개선", "안전시설개선", "작업환경개선", "기타개선", "아차사고"] as const;
/** 2026-12-04 개편 — 구분은 '아차사고'·'개선' 둘, 개선이면 분야(현장설비·안전시설·작업환경·기타)를 고른다.
 *  fields에는 '아차사고'와 '현장설비개선' 같은 기존 값을 그대로 넣어 예전 제보와 같은 모양으로 둔다 */
export const IMPROVE_AREAS = ["현장설비", "안전시설", "작업환경", "기타"] as const;
export const RANKS = ["사원", "주임", "대리", "과장", "차장", "부장"] as const;
export const isNearMiss = (v: { fields?: string[] }) => (v.fields ?? []).includes("아차사고");
export const improveAreasOf = (v: { fields?: string[] }) => IMPROVE_AREAS.filter((a) => (v.fields ?? []).includes(`${a}개선`));
export const isImprove = (v: { fields?: string[] }) => improveAreasOf(v).length > 0 || (v.fields ?? []).includes("개선");

export type NearMiss = {
  id: string;
  /** 접수번호 — 연도-일련번호(nextDocNo) */
  no: string;
  /** 요청일자 YYYY-MM-DD */
  date: string;
  /** 요청인 */
  dept: string;
  rank: string;
  name: string;
  sign?: string;
  /** 개선요청 위치 */
  location: string;
  /** 개선분야(여러 개) */
  fields: string[];
  /** 현재상황 */
  situation: string;
  /** 현장사진 — 개선 전·후 */
  beforePhoto?: string;
  afterPhoto?: string;
  /** 추가 현장사진(2026-12-22) — 전·후 2장에 더해 최대 2장, 합쳐 4장 */
  morePhotos?: string[];
  /** 처리 상태(관리자) */
  status?: "접수" | "검토중" | "조치완료";
  /** 조치 결과(2026-12-25) — 조치완료로 바꿀 때 관리자가 적는다. 예전에 완료한 제보에는 없다 */
  doneDate?: string;
  doneBy?: string;
  doneNote?: string;
  /** 아차사고의 '조치 후' 사진 — 개선 제보는 afterPhoto('개선 후')를 쓴다. 고아 사진 정리·백업에서 반드시 센다 */
  donePhoto?: string;
  /** 목록·검색용(collection 공통 칼럼) */
  facility?: string;
  process?: string;
  updatedAt: number;
};

export const today = () => {
  const d = new Date(Date.now() + 9 * 3600e3);
  return d.toISOString().slice(0, 10);
};

export function emptyNearMiss(no: string): NearMiss {
  return { id: crypto.randomUUID(), no, date: today(), dept: "용인사업소", rank: "", name: "", location: "", fields: [], situation: "", status: "접수", updatedAt: Date.now() };
}

/** 현장사진 목록(최대 4장 + 조치 후 1장) — [사진 id, 설명]. 개선 제보면 1·2번은 개선 전·후 */
export function nearMissPhotos(v: Pick<NearMiss, "beforePhoto" | "afterPhoto" | "morePhotos" | "donePhoto" | "fields">): [string, string][] {
  const near = isNearMiss(v);
  const all: [string | undefined, string][] = [[v.beforePhoto, near ? "" : "개선 전"], [v.afterPhoto, near ? "" : "개선 후"], ...(v.morePhotos ?? []).slice(0, 2).map((id) => [id, ""] as [string, string]), [v.donePhoto, "조치 후"]];
  return all.filter((x): x is [string, string] => !!x[0]);
}

export const isDone = (v: NearMiss) => v.status === "조치완료";
/** 견줄 수 있는 [조치 전, 조치 후] 사진. 아차사고의 현장사진은 전후 구분이 없으므로 따로 넣은 '조치 후' 사진이 있을 때만 */
export function donePair(v: NearMiss): [string, string] | null {
  const near = isNearMiss(v);
  const before = v.beforePhoto || (near ? v.afterPhoto || v.morePhotos?.[0] : undefined);
  const after = near ? v.donePhoto : v.afterPhoto || v.donePhoto;
  return before && after ? [before, after] : null;
}
/** 뒤집어 보여 줄 조치 결과가 있는가 */
export const hasResult = (v: NearMiss) => isDone(v) && (!!v.doneNote?.trim() || !!donePair(v));
/** 제보부터 조치까지 걸린 날수. 날짜가 없거나 앞뒤가 바뀌면 null */
export function doneDays(v: NearMiss): number | null {
  const n = Math.round((Date.parse(v.doneDate ?? "") - Date.parse(v.date)) / 864e5);
  return Number.isFinite(n) && n >= 0 ? n : null;
}
