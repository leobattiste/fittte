"use client";
import clsx from "clsx";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";
import { Tabs } from "./tabs";
import { createPortal } from "react-dom";
import { ChevronLeft, ChevronRight, Star, BadgeCheck, CloseX } from "@/components/hi";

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
    <div style={{ width: size, height: size }} className="shrink-0 -rotate-[4deg] overflow-hidden rounded-[22%]">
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
    <button
      onClick={() => (back === true ? router.back() : router.push(back))}
      className="pressable -ml-2 flex items-center text-body text-forest"
      aria-label="Back"
    >
      <ChevronLeft className="h-6 w-6" strokeWidth={2.2} />
      <span className="-ml-1">Back</span>
    </button>
  );

  // Web page style: no small bar titles. An optional row for back and actions, then the page title.
  void scrolled; void large; void transparent;
  return (
    <>
      {(backBtn || left) && (
        <div ref={ref as React.RefObject<HTMLDivElement>} className="flex h-11 items-center justify-between px-4" style={{ marginTop: "var(--safe-top)" }}>
          <div className="flex items-center">{backBtn || left}</div>
          <div className="flex items-center justify-end gap-4 text-forest">{right}</div>
        </div>
      )}
      {!(backBtn || left) && right && !title && <div ref={ref as React.RefObject<HTMLDivElement>} className="flex justify-end px-4">{right}</div>}
      {title && (
        <div className="flex items-center justify-between gap-4 px-4 pb-2 pt-0.5">
          {small ? <h2 className="text-headline">{title}</h2> : <h1 className="text-largetitle font-bold">{title}</h1>}
          {!(backBtn || left) && right && <div className="flex shrink-0 items-center gap-4 text-forest">{right}</div>}
        </div>
      )}
      {children && <div className="px-4 pb-2">{children}</div>}
    </>
  );
}

/* ───────── Grouped list (Settings style) ───────── */
export function Group({ header, footer, children, className }: { header?: string; footer?: React.ReactNode; children: React.ReactNode; className?: string }) {
  return (
    <section className={clsx("px-4", className)}>
      {header && <h3 className="pb-2 pt-7 text-charcoal text-headline">{header}</h3>}
      <div className="group-list flex flex-col gap-2.5 [&:not(:has(.row-card))]:overflow-hidden [&:not(:has(.row-card))]:rounded-group [&:not(:has(.row-card))]:border [&:not(:has(.row-card))]:border-line [&:not(:has(.row-card))]:py-4">{children}</div>
      {footer && <p className="px-4 pt-1.5 text-footnote text-charcoal-60">{footer}</p>}
    </section>
  );
}

export function Row({
  icon, label, detail, href, onClick, chevron, right, destructive, sub,
}: {
  icon?: React.ReactNode; iconBg?: string; label: React.ReactNode; detail?: React.ReactNode; href?: string;
  onClick?: () => void; chevron?: boolean; right?: React.ReactNode; destructive?: boolean; sub?: React.ReactNode;
}) {
  const inner = (
    <div className="row-card flex min-h-[46px] items-center gap-3 rounded-[28px] border border-line p-4 active:bg-charcoal/5">
      {icon && <span className="grid h-6 w-6 shrink-0 place-items-center text-forest">{icon}</span>}
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <div className="min-w-0 flex-1">
          <div className={clsx("text-body", destructive && "text-[#2B2B2B]")}>{label}</div>
          {sub && <div className="text-subhead text-charcoal-60">{sub}</div>}
        </div>
        {detail && <span className="min-w-0 max-w-[60%] break-words text-right text-body text-charcoal-60 [overflow-wrap:anywhere]">{detail}</span>}
        {right}
        {(chevron ?? Boolean(href)) && <ChevronRight className="h-6 w-6 text-charcoal-30" strokeWidth={2.4} />}
      </div>
    </div>
  );
  if (href) return <Link href={href} className="block">{inner}</Link>;
  if (onClick) return <button onClick={onClick} className="block w-full text-left">{inner}</button>;
  return inner;
}

/* ───────── Switch ───────── */
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      role="switch" aria-checked={checked} aria-label={label} onClick={() => onChange(!checked)}
      className={clsx("relative h-[46px] w-[76px] shrink-0 rounded-full transition-colors duration-200", checked ? "bg-forest" : "border border-line")}
    >
      <span className={clsx(
        "absolute left-0 top-[4px] h-[38px] w-[38px] rounded-full transition-transform duration-300 ease-ios",
        checked ? "translate-x-[34px] bg-white" : "translate-x-[3px] border border-line bg-white",
      )} />
    </button>
  );
}

/* Text tabs; retained name for callers of the shared control. */
export function Segmented<T extends string>({ options, value, onChange, className }: { options: { value: T; label: string }[]; value: T; onChange: (v: T) => void; className?: string }) {
  const id = useId();
  return <Tabs id={id} label="Options" options={options} value={value} onChange={onChange} className={className} />;
}

/* ───────── Buttons ───────── */
export function Button({ children, variant = "filled", className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "filled" | "tinted" | "plain" | "dark" }) {
  return (
    <button
      {...p}
      className={clsx(
        "pressable inline-flex h-[46px] items-center justify-center gap-2 rounded-full px-5 text-body font-normal disabled:cursor-not-allowed",
        // Disabled stays readable: a light fill or a kept outline with muted text, never a faded block
        variant === "filled" && "bg-forest text-cream disabled:bg-cream-200 disabled:text-charcoal-60",
        variant === "tinted" && "border border-line text-forest disabled:text-charcoal-60",
        variant === "dark" && "bg-charcoal text-cream disabled:bg-cream-200 disabled:text-charcoal-60",
        variant === "plain" && "text-forest disabled:text-charcoal-60",
        className,
      )}
    >
      {children}
    </button>
  );
}

export function Chip({ active, children, onClick, icon }: { active?: boolean; children: React.ReactNode; onClick?: () => void; icon?: React.ReactNode }) {
  return (
    <button onClick={onClick}
      className={clsx("pressable inline-flex h-[46px] shrink-0 items-center gap-1.5 rounded-full px-4 text-body font-normal transition-colors",
        active ? "border border-forest bg-forest text-cream" : "border border-line text-charcoal")}>
      {icon}{children}
    </button>
  );
}

export function Stars({ value, size = 13 }: { value: number; size?: number }) {
  return (
    <span className="inline-flex items-center gap-1">
      <Star className="fill-current text-current" style={{ width: size, height: size }} />
      <span className="font-semibold tabular-nums">{value.toFixed(1)}</span>
    </span>
  );
}

export function Verified({ className }: { className?: string }) {
  return <BadgeCheck className={clsx(className ?? "h-6 w-6 text-forest")} aria-label="Verified partner" />;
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

export function Sheet({ open, onClose, children, title, hideTitle, detent = "large", desktopDrawer = false, desktopMenu = false }: { open: boolean; onClose: () => void; children: React.ReactNode; title?: string; hideTitle?: boolean; detent?: "medium" | "large" | "auto"; desktopDrawer?: boolean; desktopMenu?: boolean }) {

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
    <dialog ref={dialog} className="fixed inset-0 m-0 h-full max-h-none w-full max-w-none overflow-visible border-0 bg-transparent p-0 text-charcoal backdrop:bg-transparent" aria-modal="true" aria-label={title ?? "Dialog"}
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
      <div className={clsx("animate-fade absolute inset-0 bg-black/35", desktopMenu && "lg:bg-transparent")} onClick={onClose} aria-hidden="true" />
      <div
        className={clsx("animate-sheet absolute inset-x-0 bottom-0 mx-auto flex w-full max-w-[430px] flex-col rounded-t-sheet bg-cream",
          desktopDrawer ? "sheet-desktop-drawer" : desktopMenu ? "sheet-desktop-menu" : "sheet-panel",
          detent === "large" ? "top-[54px]" : detent === "auto" ? "max-h-[calc(100%-54px)]" : "max-h-[62%]")}
        style={{ transform: drag ? `translateY(${drag}px)` : undefined, transition: start.current === null ? "transform .35s cubic-bezier(.32,.72,0,1)" : "none" }}
      >
        <div
          className="sheet-drag-handle flex cursor-grab touch-none justify-center pb-1 pt-[6px]"
          onPointerDown={(e) => { start.current = e.clientY; (e.target as HTMLElement).setPointerCapture(e.pointerId); }}
          onPointerMove={(e) => { if (start.current !== null) setDrag(Math.max(0, e.clientY - start.current)); }}
          onPointerUp={() => { const d = drag; start.current = null; setDrag(0); if (d > 110) onClose(); }}
        >
          <span className="h-[5px] w-9 rounded-full bg-charcoal/20" />
        </div>
        {title && (
          <div className="sheet-heading relative flex h-11 items-center justify-center px-4">
            <span className={clsx("text-headline", hideTitle && "hidden", desktopDrawer && "lg:inline")}>{title}</span>
            <button onClick={onClose} aria-label="Close" className="absolute right-1.5 grid h-[46px] w-[46px] place-items-center text-forest"><CloseX className="h-6 w-6" /></button>
          </div>
        )}
        <div className="no-scrollbar flex-1 overflow-y-auto pb-[calc(16px+var(--safe-bottom))]">{children}</div>
      </div>
    </dialog>
  );
}

/* ───────── Toast (HUD) ───────── */
export function Toast({ text }: { text: string | null }) {
  const modal = useSyncExternalStore(subscribeSheets, topSheet, serverSheet);
  if (!text) return null;
  const content = (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(108px+var(--safe-bottom))] z-[60] flex justify-center px-6" role="status" aria-live="polite">
      <div key={text} className="animate-toast rounded-full bg-forest px-4 py-2.5 text-subhead font-semibold text-white">{text}</div>
    </div>
  );
  // Native dialogs occupy the browser's top layer. Keep feedback in the current
  // modal, then move it back to the page (or parent modal) as that modal closes.
  return modal ? createPortal(content, modal) : content;
}

export function Empty({ title, text, action }: { icon?: React.ReactNode; title: string; text: string; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start px-4 pt-6 text-left">
      <h3 className="text-title3 font-semibold">{title}</h3>
      <p className="mt-1.5 text-subhead text-charcoal-60">{text}</p>
      {action && <div className="mt-5">{action}</div>}
    </div>
  );
}

export const money = (n: number) => `$${n % 1 === 0 ? n : n.toFixed(2)}`;

/** Gray placeholder block shown while content loads. */
export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("skeleton rounded-[14px]", className)} aria-hidden />;
}
