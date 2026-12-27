"use client";
import { ACCENTS, ACCENT_NAMES, type Accent } from "@/lib/barbers";
import { t } from "@/lib/i18n";

/** The colors a barber can pick for their website and designs. */
export function Swatches({ value, onPick }: { value: Accent; onPick: (a: Accent) => void }) {
  return (
    <div className="grid max-w-[400px] grid-cols-8 justify-items-center gap-1" role="radiogroup" aria-label={t("Color")}>
      {(Object.keys(ACCENTS) as Accent[]).map((a) => <button key={a} type="button" role="radio" aria-checked={a === value} aria-label={t(ACCENT_NAMES[a])} onClick={() => onPick(a)} className={`pressable grid aspect-square w-full max-w-11 place-items-center rounded-full ${a === value ? "shadow-[inset_0_0_0_2px_rgb(var(--ink))]" : ""}`}><span className="h-[72%] w-[72%] rounded-full bg-ink shadow-[inset_0_0_0_.5px_var(--edge)]" style={ACCENTS[a] ? { background: ACCENTS[a]! } : undefined} /></button>)}
    </div>
  );
}
