/**
 * 아차사고/개선 제보서 인쇄 서식(2026-12-04) — A4 세로 1장. 제보 화면의 [PDF]에서 인쇄 창을 열어 'PDF로 저장'으로 받는다.
 * 칸: 구분 · 요청일자 · 접수번호 · 요청인(소속·직급·성명·서명) · 위치 · 현재상황 · 현장사진 · 처리 상태
 */
import { usePhotoUrl } from "@/components/photo";
import { improveAreasOf, isDone, isImprove, isNearMiss, nearMissPhotos, type NearMiss } from "@/lib/nearMiss";

function Img({ id, cap }: { id?: string; cap: string }) {
  const url = usePhotoUrl(id);
  return (
    <div className="nm-ph">
      {cap && <div className="nm-cap">{cap}</div>}
      <div className="nm-frame">{url ? <img src={url} alt={cap || "현장사진"} /> : <span>사진 없음</span>}</div>
    </div>
  );
}
function Sign({ id }: { id?: string }) {
  const url = usePhotoUrl(id);
  return url ? <img className="nm-sign" src={url} alt="서명" /> : <span className="nm-muted">(서명)</span>;
}
const box = (on: boolean) => (on ? "☑" : "☐");

export function NearMissSheet({ value: v }: { value: NearMiss }) {
  const near = isNearMiss(v), improve = isImprove(v), areas = improveAreasOf(v);
  const phs = nearMissPhotos(v);
  const hasPhoto = phs.length > 0;
  return (
    <div className="print-root sheet sheet-nearmiss">
      <style>{`@page{size:A4 portrait;margin:15mm}
.sheet-nearmiss .print-page{width:180mm;box-sizing:border-box;padding:0}
@media screen{.sheet-nearmiss .print-page{padding:12mm 15mm;width:210mm}}
.sheet-nearmiss{font-family:"Noto Sans KR","Malgun Gothic",sans-serif;color:#000;font-size:10.5pt}
.sheet-nearmiss h1{text-align:center;font-size:20pt;font-weight:800;margin:0 0 6mm;letter-spacing:.1em}
.sheet-nearmiss table{width:100%;border-collapse:collapse;table-layout:fixed}
.sheet-nearmiss th,.sheet-nearmiss td{border:1px solid #000;padding:2.2mm 2.6mm;vertical-align:middle}
.sheet-nearmiss th{background:#EEF1F2;font-weight:700;width:28mm;text-align:center}
.sheet-nearmiss .nm-sit{height:60mm;vertical-align:top;white-space:pre-wrap;line-height:1.6}
.sheet-nearmiss .nm-phs{display:grid;grid-template-columns:1fr 1fr;gap:3mm}
.sheet-nearmiss .nm-cap{text-align:center;font-weight:700;margin-bottom:1.5mm}
.sheet-nearmiss .nm-frame{height:62mm;border:1px solid #999;display:flex;align-items:center;justify-content:center;overflow:hidden}
.sheet-nearmiss .nm-phs4 .nm-frame{height:42mm}
.sheet-nearmiss .nm-phs5 .nm-frame{height:27mm}
.sheet-nearmiss .nm-frame img{max-width:100%;max-height:100%;object-fit:contain}
.sheet-nearmiss .nm-frame span,.sheet-nearmiss .nm-muted{color:#999;font-size:9pt}
.sheet-nearmiss .nm-sign{max-height:12mm;max-width:100%}
.sheet-nearmiss .nm-kind span{margin-right:6mm}`}</style>
      <div className="print-page">
        <h1>{near && !improve ? "아차사고 제보" : improve && !near ? "개선 요청서" : "아차사고 · 개선 제보서"}</h1>
        <table>
          <colgroup><col style={{ width: "26mm" }} /><col /><col style={{ width: "26mm" }} /><col /></colgroup>
          <tbody>
            <tr>
              <th>구분</th>
              <td colSpan={3} className="nm-kind">
                <span>{box(near)} 아차사고</span>
                <span>{box(improve)} 개선{improve && areas.length ? ` (${areas.join(", ")})` : ""}</span>
              </td>
            </tr>
            <tr><th>요청일자</th><td>{v.date}</td><th>접수번호</th><td>{v.no}</td></tr>
            <tr><th>소속</th><td>{v.dept}</td><th>직급</th><td>{v.rank}</td></tr>
            <tr><th>성명</th><td>{v.name}</td><th>서명</th><td><Sign id={v.sign} /></td></tr>
            <tr><th>위치</th><td colSpan={3}>{v.location}</td></tr>
            <tr><th>현재상황</th><td colSpan={3} className="nm-sit">{v.situation}</td></tr>
            <tr>
              <th>현장사진</th>
              <td colSpan={3}>
                {hasPhoto ? (
                  <div className={phs.length > 4 ? "nm-phs nm-phs5" : phs.length > 2 ? "nm-phs nm-phs4" : "nm-phs"}>
                    {phs.map(([id, cap]) => <Img key={id} id={id} cap={cap} />)}
                  </div>
                ) : <span className="nm-muted">첨부된 사진이 없습니다</span>}
              </td>
            </tr>
            <tr><th>처리 상태</th><td colSpan={3}>{v.status ?? "접수"}{isDone(v) && (v.doneDate || v.doneBy) ? ` (${[v.doneDate, v.doneBy].filter(Boolean).join(" · ")})` : ""}</td></tr>
            {isDone(v) && v.doneNote?.trim() && <tr><th>조치 내용</th><td colSpan={3} style={{ whiteSpace: "pre-wrap", lineHeight: 1.5 }}>{v.doneNote}</td></tr>}
          </tbody>
        </table>
      </div>
    </div>
  );
}
