/**
 * 인쇄(2026-12-25) — 모든 [인쇄] 버튼이 이 함수를 쓴다.
 * 아이폰 홈 화면 앱과 카카오톡 같은 앱 속 브라우저에서는 window.print()가 아무 반응 없이 끝난다.
 * 그런 곳에서는 인쇄 서식(.print-root)을 PDF 파일로 만들어 공유 창(프린트·파일 저장·전송)을 연다.
 * 그 밖에는 하던 대로 인쇄 창을 연다.
 */
import * as React from "react";
import { createRoot } from "react-dom/client";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui";

const MM = 96 / 25.4;
const SCALE = 2.5;

function needsPdf() {
  const ua = navigator.userAgent;
  const ios = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  const app = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
  const inApp = /KAKAOTALK|NAVER|Line\/|FBAN|FBAV|Instagram|; wv\)/i.test(ua);
  return typeof window.print !== "function" || inApp || (ios && app);
}

/** 서식별 파일 이름 */
const NAMES: Record<string, string> = {
  assessment: "위험성평가표", photo: "감소대책 사진대지", hazard: "유해위험정보", report: "위험성평가 보고서", monthly: "월간 보고서",
  inspection: "순회점검 조사표", "inspection-photo": "순회점검 사진대지", training: "교육 실시서", circular: "공람표", job: "작업 위험성평가",
  tbm: "TBM 회의록", education: "안전보건교육일지", annual: "연간계획표", survey: "설문지", stopwork: "작업중지 요청서",
  stoporder: "작업중지명령서", stopreport: "작업중지권 운영 현황", priority: "우선조치 요청서", nearmiss: "아차사고 개선 제보서",
};
const sheetName = (root: Element) => [...root.classList].reverse().map((c) => NAMES[c.replace(/^sheet-/, "")]).find(Boolean) ?? "RAS 문서";

/** 서식에 적힌 @page — 종이 방향과 여백(mm) */
function paperOf(root: Element) {
  const css = [...root.querySelectorAll("style")].map((s) => s.textContent ?? "").join("");
  const land = /@page\{size:A4 landscape/.test(css);
  const m = (css.match(/@page\{[^}]*margin:([^;}]+)/)?.[1] ?? "15mm").trim().split(/\s+/).map(parseFloat);
  return { land, w: land ? 297 : 210, h: land ? 210 : 297, top: m[0], side: m[1] ?? m[0], bottom: m[2] ?? m[0] };
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
const roots = () => [...document.querySelectorAll<HTMLElement>(".print-root")];

/** 마지막 입력까지 서식에 옮기고, 쪽 나눔과 사진이 끝나길 기다린다 */
async function settle() {
  window.dispatchEvent(new Event("beforeprint"));
  await wait(60);
  // 높이를 재는 중인 서식에는 아직 @page가 없다
  for (let i = 0; i < 60 && (!roots().length || roots().some((r) => !r.querySelector("style"))); i++) await wait(50);
  const imgs = roots().flatMap((r) => [...r.querySelectorAll("img")]);
  await Promise.race([
    Promise.all(imgs.map((im) => (im.complete ? null : new Promise((r) => { im.addEventListener("load", r); im.addEventListener("error", r); })))),
    wait(15000),
  ]);
}

export async function buildPdf(onPage?: (n: number, all: number) => void): Promise<{ blob: Blob; name: string }> {
  await settle();
  const [{ default: html2canvas }, { jsPDF }] = await Promise.all([import("html2canvas-pro"), import("jspdf")]);
  const pages = roots().flatMap((root) => [...root.querySelectorAll<HTMLElement>(".print-page")].map((page) => ({ root, page })));
  if (!pages.length) throw new Error("인쇄할 내용이 없습니다");
  let pdf: InstanceType<typeof jsPDF> | null = null;
  for (let i = 0; i < pages.length; i++) {
    onPage?.(i + 1, pages.length);
    const { root, page } = pages[i];
    const paper = paperOf(root);
    const canvas = await html2canvas(page, {
      scale: SCALE, useCORS: true, backgroundColor: "#ffffff", logging: false,
      // 이 쪽과 상관없는 화면은 복제하지 않는다
      ignoreElements: (el) => document.body.contains(el) && el !== document.body && !el.contains(page) && !page.contains(el) && el.tagName !== "STYLE",
      onclone: (doc, el) => {
        const r = el.closest<HTMLElement>(".print-root")!;
        doc.body.replaceChildren(r);
        doc.body.style.cssText = "margin:0;padding:0;background:#fff";
        r.style.cssText = "position:static;left:0;opacity:1;width:max-content;margin:0;background:#fff";
        r.querySelectorAll(".no-print").forEach((n) => n.remove());
      },
    });
    const box = page.getBoundingClientRect();
    const wMm = box.width / MM, k = canvas.width / box.width;
    // 화면용으로 여백까지 품은 서식(종이 폭 그대로)은 여백을 더하지 않는다
    const full = wMm > paper.w - 2;
    const x = full ? 0 : Math.max(0, (paper.w - wMm) / 2), y = full ? 0 : paper.top;
    const room = (paper.h - y - (full ? 0 : paper.bottom)) * MM;
    // 조금 넘치는 쪽은 줄여서 한 장에, 많이 넘치면 행 사이에서 나눈다
    const shrink = box.height > room && box.height <= room * 1.05 ? room / box.height : 1;
    const ends = [...page.querySelectorAll("tr")].map((t) => t.getBoundingClientRect().bottom - box.top);
    for (let from = 0; from < box.height - 2; ) {
      let to = box.height;
      if (shrink === 1 && to - from > room) to = Math.max(...ends.filter((e) => e > from + room * 0.3 && e <= from + room), 0) || from + room;
      const cut = document.createElement("canvas");
      cut.width = canvas.width;
      cut.height = Math.max(1, Math.min(canvas.height - Math.round(from * k), Math.ceil((to - from) * k)));
      cut.getContext("2d")!.drawImage(canvas, 0, -Math.round(from * k));
      const dir = paper.land ? "landscape" : "portrait";
      if (pdf) pdf.addPage("a4", dir); else pdf = new jsPDF({ unit: "mm", format: "a4", orientation: dir, compress: true });
      const w = wMm * shrink;
      pdf.addImage(cut.toDataURL("image/jpeg", 0.92), "JPEG", x + (wMm - w) / 2, y, w, (cut.height / k / MM) * shrink);
      cut.width = cut.height = 0;
      from = to;
    }
    canvas.width = canvas.height = 0; // 아이폰은 캔버스 메모리가 빠듯하다
  }
  window.dispatchEvent(new Event("afterprint"));
  return { blob: pdf!.output("blob"), name: sheetName(pages[0].root) };
}

function PdfJob({ label, onDone }: { label?: string; onDone: () => void }) {
  const [msg, setMsg] = React.useState("PDF 만드는 중…");
  const [file, setFile] = React.useState<File | null>(null);
  const [failed, setFailed] = React.useState("");
  const gone = React.useRef(false);
  const close = () => { gone.current = true; onDone(); };

  const share = async (f: File) => {
    if (navigator.canShare?.({ files: [f] })) {
      try {
        await navigator.share({ files: [f] });
      } catch (e) {
        // 만드는 데 시간이 걸리면 공유 창을 저절로 열 수 없다 — 버튼을 한 번 더 누르게 한다
        if (!(e instanceof Error && e.name === "AbortError")) return setFile(f);
      }
    } else {
      const url = URL.createObjectURL(f);
      const a = document.createElement("a");
      a.href = url; a.download = f.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 30000);
    }
    close();
  };

  React.useEffect(() => {
    buildPdf((n, all) => setMsg(all > 1 ? `PDF 만드는 중… ${n}/${all}쪽` : "PDF 만드는 중…"))
      .then(({ blob, name }) => {
        if (gone.current) return;
        const full = [name, label].filter(Boolean).join("_").replace(/[\\/:*?"<>|]+/g, "-");
        return share(new File([blob], `${full}.pdf`, { type: "application/pdf" }));
      })
      .catch((e) => setFailed(e instanceof Error ? e.message : String(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div className="no-print fixed inset-0 z-[100] flex items-center justify-center bg-black/45 px-8">
      <div role="dialog" aria-modal="true" aria-label="인쇄" className="w-full max-w-xs rounded-2xl bg-background p-5 text-center">
        <p role="status" className="flex items-center justify-center gap-2 text-base font-bold break-keep">
          {!file && !failed && <Loader2 className="size-5 animate-spin" />}
          {failed ? "PDF를 만들지 못했습니다" : file ? "PDF가 준비됐습니다" : msg}
        </p>
        {file && <p className="mt-1.5 text-sm text-muted-foreground break-keep">열리는 창에서 프린트나 파일 저장을 고르세요.</p>}
        {failed && <p className="mt-1.5 text-sm text-muted-foreground break-all">{failed}</p>}
        <div className="mt-4 flex gap-2">
          <Button variant="outline" size="lg" className="flex-1" onClick={close}>{file || failed ? "닫기" : "취소"}</Button>
          {file && <Button size="lg" className="flex-1" onClick={() => void share(file)}>PDF 열기</Button>}
        </div>
      </div>
    </div>
  );
}

let busy = false;
/** PDF 파일로 만들어 공유 창(없으면 내려받기)을 연다 */
export function sharePdf(label?: string) {
  if (busy) return;
  busy = true;
  const host = document.body.appendChild(document.createElement("div"));
  const root = createRoot(host);
  root.render(<PdfJob label={label} onDone={() => { busy = false; setTimeout(() => { root.unmount(); host.remove(); }); }} />);
}

/** [인쇄] — label은 파일 이름 뒤에 붙는다(공정명 등) */
export function printDoc(label?: string) {
  if (needsPdf()) sharePdf(label);
  else window.print();
}
