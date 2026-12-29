/**
 * 인트라넷 디자인 시스템 프리미티브 (정본 클래스 그대로 이식)
 * 근거: ~/.claude/skills/intranet-style/reference/02-primitives.md
 * - 2026-12-24 작업허가서와 같은 모양으로 맞춤: 컨트롤 40px(휴대폰 44px), 입력은 흰 바탕에 테두리
 * - Radix 대신 네이티브 요소를 쓰는 곳(Select, Dialog)은 클래스만 정본을 따른다.
 */
import * as React from "react";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";

/* ── Button ────────────────────────────────────────────────── */
const BTN_BASE =
  "group/button inline-flex shrink-0 items-center justify-center rounded-xl border border-transparent bg-clip-padding text-sm font-bold whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4";

const BTN_VARIANT = {
  default: "bg-primary text-primary-foreground hover:bg-primary/80",
  outline:
    "border-field bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
  secondary:
    "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)]",
  ghost: "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground",
  destructive: "bg-[#fbe3e3] text-[#a91f1f] hover:bg-destructive/20",
  link: "text-accent-foreground underline-offset-4 hover:underline",
} as const;

/* 휴대폰(768px 미만)은 손가락으로 누르기 좋게 44px, PC는 40px(2026-12-24) */
const BTN_SIZE = {
  default: "h-11 gap-1.5 px-3.5 md:h-10",
  xs: "h-8 gap-1 px-2.5 text-xs [&_svg:not([class*='size-'])]:size-3.5",
  sm: "h-10 gap-1 px-3 md:h-9",
  lg: "h-12 gap-1.5 px-4 text-[15px] md:h-11",
  icon: "size-11 md:size-10",
  "icon-xs": "size-9 md:size-8 [&_svg:not([class*='size-'])]:size-4",
  "icon-sm": "size-10 md:size-9",
  "icon-lg": "size-11 md:size-10 [&_svg:not([class*='size-'])]:size-[18px]",
} as const;

export type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: keyof typeof BTN_VARIANT;
  size?: keyof typeof BTN_SIZE;
};

export function Button({ className, variant = "default", size = "default", ...props }: ButtonProps) {
  return <button className={cn(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], className)} {...props} />;
}

/* ── Input / Textarea ──────────────────────────────────────── */
const FIELD_BASE =
  "w-full min-w-0 rounded-xl border border-field bg-background text-base transition-[color,box-shadow] duration-200 outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:pointer-events-none disabled:cursor-not-allowed disabled:opacity-50 md:text-sm";

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(
  function Input({ className, ...props }, ref) {
    return <input ref={ref} className={cn(FIELD_BASE, "h-11 px-3 py-1 md:h-10", className)} {...props} />;
  },
);

/* field-sizing:content를 못 쓰는 브라우저(일부 Safari)는 글 길이에 맞춰 높이를 직접 늘린다 — 글이 잘려 숨지 않게 */
const FIELD_SIZING = typeof CSS !== "undefined" && CSS.supports?.("field-sizing", "content");
export function Textarea({ className, ...props }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = React.useRef<HTMLTextAreaElement>(null);
  React.useLayoutEffect(() => {
    const el = ref.current;
    if (FIELD_SIZING || !el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight + 2}px`;
  }, [props.value]);
  return (
    <textarea
      ref={ref}
      className={cn(FIELD_BASE, "flex field-sizing-content min-h-20 resize-none px-3 py-2.5", className)}
      {...props}
    />
  );
}

/** 글이 길면 줄을 바꿔 세로로 늘어나는 선택 상자 — 보이는 칸은 글, 실제 선택은 위에 겹친 투명 select가 받는다 */
export function WrapSelect({ className, value, children, placeholder = "선택하세요", ...props }: React.SelectHTMLAttributes<HTMLSelectElement> & { placeholder?: string }) {
  const ref = React.useRef<HTMLSelectElement>(null);
  const [label, setLabel] = React.useState("");
  React.useLayoutEffect(() => {
    const el = ref.current;
    setLabel(el && el.selectedIndex >= 0 && el.value !== "" ? el.options[el.selectedIndex].text : "");
  }, [value, children]);
  return (
    <div className={cn("relative", className)}>
      <div
        aria-hidden="true"
        className={cn(
          "flex min-h-10 w-full items-center justify-between gap-1 rounded-xl border border-field bg-background px-2.5 py-1.5 text-xs leading-snug break-keep",
          props.disabled && "opacity-50",
          !label && "text-muted-foreground",
        )}
      >
        <span className="min-w-0 whitespace-normal">{label || placeholder}</span>
        <span className="shrink-0 pt-px text-muted-foreground">▾</span>
      </div>
      <select ref={ref} value={value} {...props} className="absolute inset-0 h-full w-full cursor-pointer opacity-0 disabled:cursor-not-allowed">
        {children}
      </select>
    </div>
  );
}

/* ── Select (네이티브 <select> + 정본 트리거 클래스) ────────── */
export function Select({ className, ...props }: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={cn(
        "flex h-11 items-center justify-between gap-1.5 rounded-xl border border-field bg-background px-2.5 md:h-10 text-base whitespace-nowrap transition-[color,box-shadow] duration-200 outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className,
      )}
      {...props}
    />
  );
}

/* ── Label ─────────────────────────────────────────────────── */
export function Label({ className, ...props }: React.LabelHTMLAttributes<HTMLLabelElement>) {
  return <label className={cn("text-sm leading-none font-medium text-muted-foreground select-none", className)} {...props} />;
}

/* ── Badge ─────────────────────────────────────────────────── */
const BADGE_VARIANT = {
  default: "bg-primary text-primary-foreground",
  secondary: "bg-secondary text-secondary-foreground",
  destructive: "bg-[#fbe3e3] text-[#a91f1f]",
  outline: "bg-[#eef1f2] text-[#46525a]",
  ghost: "hover:bg-muted hover:text-muted-foreground",
} as const;

export function Badge({
  className,
  variant = "default",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { variant?: keyof typeof BADGE_VARIANT }) {
  return (
    <span
      className={cn(
        "inline-flex h-6 w-fit shrink-0 items-center justify-center gap-1 overflow-hidden rounded-full border border-transparent px-2.5 py-0.5 text-xs font-bold whitespace-nowrap transition-all [&>svg]:size-3!",
        BADGE_VARIANT[variant],
        className,
      )}
      {...props}
    />
  );
}

/* ── Card ──────────────────────────────────────────────────── */
export function Card({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "group/card flex flex-col gap-(--card-spacing) overflow-hidden rounded-2xl bg-card py-(--card-spacing) text-sm text-card-foreground border [--card-spacing:--spacing(5)]",
        className,
      )}
      {...props}
    />
  );
}
export function CardHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("grid auto-rows-min items-start gap-1.5 px-(--card-spacing)", className)} {...props} />;
}
export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("font-heading text-base font-bold", className)} {...props} />;
}
export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
export function CardContent({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("px-(--card-spacing)", className)} {...props} />;
}

/* ── Table ─────────────────────────────────────────────────── */
export function TableWrap({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("relative w-full overflow-x-auto", className)} {...props} />;
}
export function Table({ className, ...props }: React.TableHTMLAttributes<HTMLTableElement>) {
  return <table className={cn("w-full caption-bottom text-sm", className)} {...props} />;
}
export function THead({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <thead className={cn("[&_tr]:border-b", className)} {...props} />;
}
export function TBody({ className, ...props }: React.HTMLAttributes<HTMLTableSectionElement>) {
  return <tbody className={cn("[&_tr:last-child]:border-0", className)} {...props} />;
}
export function TR({ className, ...props }: React.HTMLAttributes<HTMLTableRowElement>) {
  return (
    <tr
      className={cn("border-b transition-colors hover:bg-muted/50 data-[state=selected]:bg-muted", className)}
      {...props}
    />
  );
}
export function TH({ className, ...props }: React.ThHTMLAttributes<HTMLTableCellElement>) {
  return (
    <th
      className={cn("h-11 px-2 text-left align-middle text-[13px] font-medium whitespace-nowrap text-muted-foreground", className)}
      {...props}
    />
  );
}
export function TD({ className, ...props }: React.TdHTMLAttributes<HTMLTableCellElement>) {
  return <td className={cn("px-2 py-2.5 align-middle whitespace-nowrap", className)} {...props} />;
}

/* ── Checkbox ──────────────────────────────────────────────── */
export function Checkbox({ className, ...props }: React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <input
      type="checkbox"
      className={cn(
        "peer relative size-5 shrink-0 cursor-pointer appearance-none rounded-[6px] border border-field bg-background transition-shadow outline-none",
        "checked:border-primary checked:bg-primary",
        "checked:after:absolute checked:after:inset-0 checked:after:grid checked:after:place-content-center checked:after:text-[13px] checked:after:leading-none checked:after:font-bold checked:after:text-primary-foreground checked:after:content-['✓']",
        "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/30 disabled:cursor-not-allowed disabled:opacity-50",
        className,
      )}
      {...props}
    />
  );
}

/* ── Dialog (네이티브 오버레이 + 정본 클래스) ───────────────── */
export function Dialog({
  open,
  onClose,
  children,
  className,
  keepOpen,
}: {
  open: boolean;
  onClose: () => void;
  children: React.ReactNode;
  className?: string;
  /** 바깥을 눌러도 닫지 않는다 — 서명 창에서 손이 칸을 벗어나 닿으면 그리던 서명이 사라진다 */
  keepOpen?: boolean;
}) {
  React.useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="no-print fixed inset-0 isolate z-50 m-0! bg-black/45" onMouseDown={keepOpen ? undefined : onClose}>
      <div
        role="dialog"
        aria-modal="true"
        onMouseDown={(e) => e.stopPropagation()}
        className={cn(
          "fixed top-1/2 left-1/2 z-50 grid max-h-[88vh] w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-6 overflow-y-auto rounded-3xl bg-popover p-5 sm:p-6 text-sm text-popover-foreground shadow-[0_20px_50px_rgba(0,0,0,.3)] outline-none [&>*]:min-w-0 sm:max-w-md",
          className,
        )}
      >
        <Button variant="ghost" size="icon-sm" className="absolute top-4 right-4 bg-secondary" onClick={onClose} aria-label="닫기">
          <X />
        </Button>
        {children}
      </div>
    </div>
  );
}
export function DialogHeader({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col gap-1.5", className)} {...props} />;
}
export function DialogTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn("font-heading text-[17px] leading-snug font-bold", className)} {...props} />;
}
export function DialogDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn("text-sm text-muted-foreground", className)} {...props} />;
}
export function DialogFooter({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn("flex flex-col-reverse gap-2 sm:flex-row sm:justify-end", className)} {...props} />;
}

/* ── Empty state ───────────────────────────────────────────── */
export function EmptyState({ icon, children }: { icon?: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="flex flex-col items-center gap-3 py-12 text-center">
      {icon}
      <p className="text-sm text-muted-foreground">{children}</p>
    </div>
  );
}
