"use client";

import { useEffect, useRef } from "react";
import clsx from "clsx";

/** Keeps the chosen tab in view in a strip that scrolls sideways, without moving the page. */
export function useTabInView(value: string) {
  const strip = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = strip.current, on = el?.querySelector<HTMLElement>('[aria-selected="true"], [aria-current="page"]');
    if (el && on) el.scrollTo({ left: on.offsetLeft - el.offsetLeft - (el.clientWidth - on.offsetWidth) / 2, behavior: "smooth" });
  }, [value]);
  return strip;
}

export function Tabs<T extends string>({ id, label, options, value, onChange, className }: {
  id: string; label: string; options: { value: T; label: string; disabled?: boolean }[];
  value: T; onChange: (value: T) => void; className?: string;
}) {
  const strip = useTabInView(value);
  const buttons = useRef<(HTMLButtonElement | null)[]>([]);
  return <div ref={strip} className={clsx("text-tabs no-scrollbar", className)} role="tablist" aria-label={label}>
    {options.map((option, index) => <button key={option.value} type="button" role="tab"
      id={`${id}-tab-${option.value}`} aria-controls={`${id}-panel-${option.value}`}
      aria-selected={value === option.value} tabIndex={value === option.value ? 0 : -1} aria-disabled={option.disabled || undefined}
      ref={element => { buttons.current[index] = element; }} className="text-tab"
      onClick={() => { if (!option.disabled) onChange(option.value); }} onKeyDown={event => {
        // Arrow keys skip tabs that aren't available yet.
        const step = (from: number, dir: number) => { let i = from; do { i = (i + dir + options.length) % options.length; } while (options[i].disabled && i !== from); return i; };
        const next = event.key === "ArrowRight" ? step(index, 1)
          : event.key === "ArrowLeft" ? step(index, -1)
          : event.key === "Home" ? step(options.length - 1, 1) : event.key === "End" ? step(0, -1) : null;
        if (next === null || options[next].disabled) return;
        event.preventDefault(); onChange(options[next].value); buttons.current[next]?.focus();
        buttons.current[next]?.scrollIntoView({ block: "nearest", inline: "nearest" });
      }}>{option.label}</button>)}
  </div>;
}

export function TabPanel({ id, value, selected, children, className }: {
  id: string; value: string; selected: string; children: React.ReactNode; className?: string;
}) {
  return <div role="tabpanel" id={`${id}-panel-${value}`} aria-labelledby={`${id}-tab-${value}`}
    hidden={selected !== value} tabIndex={0} className={className}>{children}</div>;
}
