"use client";
import clsx from "clsx";
import Link from "next/link";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import type { Icon } from "./icons";

export interface PopItem { label: string; icon?: Icon; sub?: string; danger?: boolean; disabled?: boolean; onClick?: () => void; href?: string }
/** A button whose choices open beside it: an icon and plain words on each line. Used for every ··· menu. */
export function PopMenu({ label, items, className, children }: { label: string; items: PopItem[]; className?: string; children: React.ReactNode }) {
  const [at, setAt] = useState<DOMRect | null>(null), button = useRef<HTMLButtonElement>(null), box = useRef<HTMLDivElement>(null);
  const close = (back = true) => { setAt(null); if (back) button.current?.focus({ preventScroll: true }); };
  useEffect(() => {
    if (!at) return;
    const off = () => setAt(null);
    const scrolled = (e: Event) => { if (!(e.target instanceof Node && box.current?.contains(e.target))) off(); };
    window.addEventListener("resize", off); window.addEventListener("scroll", scrolled, true);
    return () => { window.removeEventListener("resize", off); window.removeEventListener("scroll", scrolled, true); };
  }, [at]);
  useLayoutEffect(() => { if (at) box.current?.querySelector<HTMLElement>("[role=menuitem]:not([aria-disabled=true])")?.focus({ preventScroll: true }); }, [at]);
  const keys = (e: React.KeyboardEvent) => {
    if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); return; }
    if (e.key === "Tab") { e.preventDefault(); close(); return; }
    const step = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0; if (!step) return;
    e.preventDefault();
    const all = [...(box.current?.querySelectorAll<HTMLElement>("[role=menuitem]:not([aria-disabled=true])") ?? [])], i = all.indexOf(document.activeElement as HTMLElement);
    all[(i + step + all.length) % all.length]?.focus();
  };
  const up = at ? at.top > window.innerHeight / 2 : false, right = at ? at.left + at.width / 2 > window.innerWidth / 2 : false;
  const line = "flex min-h-[48px] w-full items-center gap-3 px-4 py-2.5 text-left text-body font-normal outline-none transition-colors active:bg-ink/5 focus-visible:bg-ink/5 [@media(hover:hover)]:hover:bg-ink/5";
  const menu = at && (
    <div className="fixed inset-0 z-[70]" onClick={(e) => { e.stopPropagation(); close(); }}>
      <div ref={box} role="menu" aria-label={label} onKeyDown={keys} onClick={(e) => e.stopPropagation()} className={clsx("pop-menu animate-pop-in fixed min-w-[230px] max-w-[min(320px,calc(100vw-32px))] overflow-y-auto overscroll-contain py-1.5", up ? "origin-bottom" : "origin-top")}
        style={{ maxHeight: (up ? at.top : window.innerHeight - at.bottom) - 22, ...(up ? { bottom: window.innerHeight - at.top + 6 } : { top: at.bottom + 6 }), ...(right ? { right: Math.max(16, window.innerWidth - at.right) } : { left: Math.max(16, at.left) }) }}>
        {items.map(({ label: name, icon: I, sub, danger, disabled, onClick, href }) => {
          const inner = <>{I && <I className="h-[22px] w-[22px] shrink-0" />}<span className="min-w-0 flex-1"><span className="block">{name}</span>{sub && <span className="block text-footnote text-muted">{sub}</span>}</span></>;
          const cls = clsx(line, danger && "text-danger", disabled && "text-muted");
          return href && !disabled ? <Link key={name} role="menuitem" href={href} className={cls} {...(href.startsWith("http") ? { target: "_blank", rel: "noopener noreferrer" } : {})} onClick={() => close(false)}>{inner}</Link>
            : <button key={name} type="button" role="menuitem" aria-disabled={disabled} className={cls} onClick={() => { if (disabled) return; close(); onClick?.(); }}>{inner}</button>;
        })}
      </div>
    </div>
  );
  // An open sheet covers the page, so its menus have to live inside it.
  return <><button ref={button} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={Boolean(at)} onClick={(e) => { e.preventDefault(); setAt(e.currentTarget.getBoundingClientRect()); }} className={className}>{children}</button>
    {menu && createPortal(menu, button.current?.closest("dialog") ?? document.body)}</>;
}
