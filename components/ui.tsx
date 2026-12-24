"use client";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, BadgeCheck, CloseX } from "@/components/hi";

/* ───────── Avatars ───────── */
// Fallback when there's no photo: a colorful two-hue gradient, unique per id.
// Lightness is kept low enough (and lower for bright hues like yellow and green) that white initials and icons
// always meet contrast.
// Hand-picked pairs across the whole wheel (warm, cool, earthy), all dark enough for white text.
const TONES: [string, string][] = [
  ["#C2410C", "#EA580C"], // ember
  ["#B91C1C", "#E11D48"], // cherry
  ["#BE185D", "#DB2777"], // berry
  ["#7E22CE", "#9333EA"], // violet
  ["#4338CA", "#6366F1"], // indigo
  ["#1D4ED8", "#0284C7"], // ocean
  ["#0E7490", "#0D9488"], // lagoon
  ["#047857", "#059669"], // mint
  ["#3F6212", "#65A30D"], // olive
  ["#92400E", "#D97706"], // caramel
  ["#9F1239", "#EA580C"], // sunset
  ["#334155", "#64748B"], // slate
  ["#0F766E", "#4D7C0F"], // fern
  ["#6D28D9", "#DB2777"], // orchid
];

export const toneOf = (id: string): [string, string, string] => {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995) >>> 0; h = (h ^ (h >>> 15)) >>> 0;
  const [a, b] = TONES[h % TONES.length];
  return [a, b, "#FFFFFF"];
};

type Who = { id: string; name: string; avatarUrl?: string | null };

export function Portrait({ person, className, initialsClass }: { person: Who; className?: string; initialsClass?: string }) {
  const [a, b, ink] = toneOf(person.id);
  const initials = person.name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]).join("").replace(".", "").toUpperCase();
  if (person.avatarUrl) {
    // eslint-disable-next-line @next/next/no-img-element
    return <img src={person.avatarUrl} alt={person.name} className={clsx("object-cover", className)} />;
  }
  return (
    <div className={clsx("relative overflow-hidden", className)} style={{ background: `radial-gradient(120% 90% at 20% 10%, ${b} 0%, ${a} 70%)` }} role="img" aria-label={person.name}>
      <span className={clsx("absolute inset-0 grid place-items-center font-semibold", initialsClass ?? "text-[44px]")} style={{ color: ink }}>
        {initials}
      </span>
    </div>
  );
}

export function Avatar({ person, size = 44 }: { person: Who; size?: number }) {
  return (
    <div style={{ width: size, height: size }} className="shrink-0 overflow-hidden rounded-[24%]">
      <Portrait person={person} className="h-full w-full" initialsClass={size > 60 ? "text-[26px]" : size > 40 ? "text-[18px]" : "text-[18px]"} />
    </div>
  );
}

/* ───────── Navigation bar with iOS large title ───────── */
export function NavBar({
  title, large = true, back, right, left, children, transparent, small = false,
}: {
  title: string; large?: boolean; back?: string | true; right?: React.ReactNode; left?: React.ReactNode;
  children?: React.ReactNode; transparent?: boolean; small?: boolean;
}) {
  const router = useRouter();
  const [scrolled, setScrolled] = useState(false);
  const ref = useRef<HTMLElement | HTMLDivElement>(null);

  useEffect(() => {
    const scroller = ref.current?.closest(".app-scroll");
    if (!scroller) return;
    const on = () => setScrolled(Math.max(scroller.scrollTop, window.scrollY) > (large ? 38 : 4));
    on();
    scroller.addEventListener("scroll", on, { passive: true });
    window.addEventListener("scroll", on, { passive: true });
    return () => { scroller.removeEventListener("scroll", on); window.removeEventListener("scroll", on); };
  }, [large]);

  const backBtn = back && (
    <button type="button"
      onClick={() => (back === true ? router.back() : router.push(back))}
      className="glass pressable grid h-11 w-11 place-items-center rounded-full"
      aria-label="Back"
    >
      <ChevronLeft className="h-6 w-6" />
    </button>
  );

  // Web page style: no small bar titles. An optional row for back and actions, then the page title.
  void scrolled; void large; void transparent;
  return (
    <>
      {(backBtn || left) && (
        <div ref={ref as React.RefObject<HTMLDivElement>} className="mb-3 flex h-11 items-center justify-between px-4">
          <div className="flex items-center">{backBtn || left}</div>
          <div className="flex items-center justify-end gap-4 text-ink">{right}</div>
        </div>
      )}
      {!(backBtn || left) && right && !title && <div ref={ref as React.RefObject<HTMLDivElement>} className="flex justify-end px-4">{right}</div>}
      {title && (
        <div className="flex items-center justify-between gap-4 px-4 pb-2 pt-0.5">
          {small ? <h2 className="text-title3">{title}</h2> : <h1 className="text-largetitle font-bold">{title}</h1>}
          {!(backBtn || left) && right && <div className="flex shrink-0 items-center gap-4 text-ink">{right}</div>}
        </div>
      )}
      {children && <div className="px-4 pb-2">{children}</div>}
    </>
  );
}

/* ───────── Grouped list (iPhone Settings style) ───────── */
/** Rows about one thing on one card, under a quiet heading. Everything inside is a row; `row-pad` gives loose content the same inset. */
export function Group({ header, footer, children, className }: { header?: string; footer?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("px-4 pt-7", className)}>
      {header && <h3 className="px-4 pb-2 text-subhead text-muted">{header}</h3>}
      <div className="group-list">{children}</div>
      {footer && <p className="px-4 pt-2 text-footnote text-muted">{footer}</p>}
    </section>
  );
}

export function Row({
  icon, label, detail, href, onClick, chevron, right, destructive, sub,
}: {
  icon?: React.ReactNode; label: React.ReactNode; detail?: React.ReactNode; href?: string;
  onClick?: () => void; chevron?: boolean; right?: React.ReactNode; destructive?: boolean; sub?: React.ReactNode;
}) {
  const inner = (
    <div className={clsx("flex min-h-[52px] items-center gap-4 px-4 py-3", (href || onClick) && "transition-colors active:bg-ink/5", destructive && "text-danger")}>
      {icon && <span className="row-icon grid h-6 w-6 shrink-0 place-items-center">{icon}</span>}
      <div className="min-w-0 flex-1">
        <div className="text-body">{label}</div>
        {sub && <div className="pt-0.5 text-subhead text-muted">{sub}</div>}
      </div>
      {detail && <span className="min-w-0 max-w-[60%] text-right text-body text-muted [overflow-wrap:anywhere]">{detail}</span>}
      {right}
      {(chevron ?? Boolean(href)) && <ChevronRight className="-mr-1 h-5 w-5 shrink-0 text-faint" />}
    </div>
  );
  if (href) return <Link href={href} className="block">{inner}</Link>;
  if (onClick) return <button type="button" onClick={onClick} className="block w-full text-left">{inner}</button>;
  return inner;
}

/* ───────── Switch ───────── */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)} className="-my-2 -mr-1 grid h-11 w-[70px] shrink-0 place-items-center">
      <span className={clsx("relative h-7 w-[62px] rounded-full transition-colors duration-200", checked ? "bg-blue" : "bg-[rgba(120,120,128,.36)]")}>
        <span className={clsx("absolute left-0 top-[2px] h-6 w-[38px] rounded-full bg-white shadow-sm transition-transform duration-300 ease-ios", checked ? "translate-x-[22px]" : "translate-x-[2px]")} />
      </span>
    </button>
  );
}

/** Two or three answers side by side, one chosen. */
export function Segmented<T extends string>({ options, value, onChange, label = "Options" }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; label?: string }) {
  return (
    <div className="segments" role="radiogroup" aria-label={label}>
      {options.map((o) => <button key={o.value} type="button" role="radio" aria-checked={o.value === value} onClick={() => onChange(o.value)} className="segment">{o.label}</button>)}
    </div>
  );
}

/* ───────── Buttons ───────── */
/** filled: the one main action. tinted: every other one. danger: removes something for good. */
export function Button({ children, variant = "filled", small, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "filled" | "tinted" | "danger"; small?: boolean }) {
  return (
    <button
      {...p}
      className={clsx(
        "pressable inline-flex items-center justify-center gap-2 rounded-full text-center text-body disabled:cursor-not-allowed disabled:!transform-none",
        small ? "min-h-[44px] px-4" : "min-h-[50px] px-5",
        // Disabled stays readable: a see-through fill with gray words, never a faded block
        variant === "filled" && "bg-ink text-paper disabled:bg-chip disabled:text-muted",
        variant === "tinted" && "bg-chip text-ink disabled:text-muted",
        variant === "danger" && "bg-danger text-paper disabled:bg-chip disabled:text-muted",
        className,
      )}
    >
      {children}
    </button>
  );
}
/** The same looks for links. */
export const linkButton = { filled: "pressable inline-flex min-h-[50px] items-center justify-center rounded-full bg-ink px-5 text-body text-paper", tinted: "pressable inline-flex min-h-[50px] items-center justify-center rounded-full bg-chip px-5 text-body text-ink" };

export function Verified({ className }: { className?: string }) {
  return <BadgeCheck className={clsx(className ?? "h-6 w-6 text-ink")} aria-label="Verified partner" />;
}

/* ───────── Bottom sheet ───────── */
// Shared locks preserve the original page styles while nested dialogs are open.
let openSheets = 0;
let previousBodyOverflow = "";
let previousPageOverflow = "";
let previousBodyPadding = "";
const sheetStack: HTMLDialogElement[] = [];
const sheetListeners = new Set<() => void>();
const subscribeSheets = (listener: () => void) => { sheetListeners.add(listener); return () => { sheetListeners.delete(listener); }; };
const topSheet = () => [...sheetStack].reverse().find((element) => element.isConnected && element.open) ?? null;
const notifySheets = () => { sheetListeners.forEach((listener) => listener()); };
const serverSheet = () => null;

export function Sheet({ open, onClose, children, title, hideTitle, detent = "large", menu = false }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string; hideTitle?: boolean; detent?: "large" | "auto"; /** A glass menu under the header's menu button instead of a sheet. */ menu?: boolean }) {

  const [drag, setDrag] = useState(0);
  const start = useRef<number | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    const element = dialog.current;
    if (!open || !element) return;
    const previousFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    start.current = null;
    setDrag(0);
    if (openSheets++ === 0) {
      previousBodyOverflow = document.body.style.overflow;
      previousPageOverflow = document.documentElement.style.overflow;
      previousBodyPadding = document.body.style.paddingRight;
      const scrollbarWidth = window.innerWidth - document.documentElement.clientWidth;
      if (scrollbarWidth > 0) document.body.style.paddingRight = `${parseFloat(getComputedStyle(document.body).paddingRight) + scrollbarWidth}px`;
      document.body.style.overflow = "hidden";
      document.documentElement.style.overflow = "hidden";
    }
    // Native modal dialogs make covered content inert, contain keyboard focus and
    // route Escape only to the topmost dialog, including when sheets are nested.
    element.showModal();
    sheetStack.push(element);
    notifySheets();
    return () => {
      const index = sheetStack.indexOf(element);
      if (index !== -1) sheetStack.splice(index, 1);
      if (element.open) element.close();
      notifySheets();
      if (--openSheets === 0) {
        document.body.style.overflow = previousBodyOverflow;
        document.documentElement.style.overflow = previousPageOverflow;
        document.body.style.paddingRight = previousBodyPadding;
      }
      const top = sheetStack[sheetStack.length - 1];
      if (previousFocus?.isConnected && (!top || top.contains(previousFocus))) previousFocus.focus({ preventScroll: true });
    };
  }, [open]);

  if (!open) return null;
  return (
    <dialog ref={dialog} className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0 text-ink backdrop:bg-transparent" aria-modal="true" aria-label={title ?? "Dialog"}
      onCancel={(e) => { e.preventDefault(); onClose(); }}
      onKeyDown={(e) => {
        const element = e.currentTarget;
        if (e.key !== "Tab" || topSheet() !== element) return;
        const controls = Array.from(element.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'))
          .filter((control) => control.getClientRects().length > 0 && getComputedStyle(control).visibility !== "hidden");
        const first = controls[0], last = controls[controls.length - 1];
        if (!first) { e.preventDefault(); element.focus(); return; }
        if (e.shiftKey && (document.activeElement === first || document.activeElement === element)) { e.preventDefault(); last.focus(); }
        else if (!e.shiftKey && (document.activeElement === last || document.activeElement === element)) { e.preventDefault(); first.focus(); }
      }}>
      <div className={clsx("animate-fade absolute inset-0", !menu && "bg-[var(--dim)]")} onClick={onClose} aria-hidden="true" />
      {menu ? <div className="menu-place menu-surface glass no-scrollbar absolute overflow-y-auto">{children}</div> : <div
        className={clsx("sheet-surface sheet-panel animate-sheet absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[430px] flex-col overflow-hidden",
          detent === "large" ? "top-[calc(var(--safe-top)+20px)]" : "max-h-[calc(100%-var(--safe-top)-20px)]")}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: start.current === null ? "transform .35s cubic-bezier(.32,.72,0,1)" : "none" }}
      >
        {/* The whole bar drags the sheet down to close it, as on iPhone. */}
        <div
          className="relative flex h-[72px] shrink-0 cursor-grab touch-none items-center justify-center px-[72px] lg:cursor-default"
          onPointerDown={(e) => { if ((e.target as HTMLElement).closest("button")) return; start.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current)); }}
          onPointerUp={() => { const d = drag; start.current = null; setDrag(0); if (d > 110) onClose(); }}
        >
          <button type="button" onClick={onClose} aria-label="Close" className="glass pressable absolute left-4 top-[14px] grid h-11 w-11 place-items-center rounded-full"><CloseX className="h-5 w-5" /></button>
          {title && !hideTitle && <h2 className="truncate text-headline">{title}</h2>}
        </div>
        <div className="no-scrollbar flex-1 overflow-y-auto pb-[calc(20px+var(--safe-bottom))]">{children}</div>
      </div>}
    </dialog>
  );
}

/* ───────── Toast (HUD) ───────── */
export function Toast({ text }: { text: string | null }) {
  const modal = useSyncExternalStore(subscribeSheets, topSheet, serverSheet);
  if (!text) return null;
  const content = (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(108px+var(--safe-bottom))] z-[60] flex justify-center px-6" role="status" aria-live="polite">
      <div key={text} className="animate-toast rounded-full bg-ink px-5 py-3 text-center text-subhead font-semibold text-paper">{text}</div>
    </div>
  );
  // Native dialogs occupy the browser's top layer. Keep feedback in the current
  // modal, then move it back to the page (or parent modal) as that modal closes.
  return modal ? createPortal(content, modal) : content;
}

export function Empty({ title, text, action, page }: { icon?: React.ReactNode; /** The whole page, so its title is the main heading. */ page?: boolean; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start px-4 pt-6 text-left">
      {page ? <h1 className="text-title3 font-semibold">{title}</h1> : <h2 className="text-title3 font-semibold">{title}</h2>}
      <p className="mt-1.5 text-subhead text-muted">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

/** Something didn't load: say so and offer another try, instead of showing an empty list. */
export function LoadError({ text, onRetry }: { text: string; onRetry: () => void }) {
  return (
    <div className="card mx-4 mt-6 p-4" role="alert">
      <p className="text-body">{text}</p>
      <Button variant="tinted" className="mt-3" onClick={onRetry}>Try again</Button>
    </div>
  );
}

export const money = (n: number) => `$${n % 1 === 0 ? n : n.toFixed(2)}`;

/** Placeholder block shown while content loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton rounded-card", className)} aria-hidden />;
}
