"use client";
import clsx from "clsx";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { openTimes } from "@/lib/barbers";
import { addDays, dateIn, dayShort, fullDay, monthName, parts, t, timeOf, weekday } from "@/lib/i18n";
import { Button, LoadError, Skeleton } from "./ui";

const STEP = 14;
/** Days across the top, that day's open times below. Only times the database says are really free. */
export function TimePicker({ barber, minutes, timezone, value, onChange, moving, reload = 0 }: { barber: string; minutes: number; timezone: string; value: string | null; onChange: (iso: string | null) => void; moving?: string; /** Change it to ask again, for example after a time was taken. */ reload?: number }) {
  const today = dateIn(new Date(), timezone);
  const [days, setDays] = useState(STEP);
  const [open, setOpen] = useState<string[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [day, setDay] = useState<string | null>(null);
  const asked = useRef(0);

  const load = useCallback(async () => {
    const turn = ++asked.current; // a slow answer for the old length must not replace the new one
    setFailed(false); setOpen(null);
    try {
      const got: string[] = [];
      for (let i = 0; i < days; i += STEP) got.push(...await openTimes(barber, minutes, addDays(today, i), STEP, moving));
      if (turn === asked.current) setOpen(got);
    } catch { if (turn === asked.current) setFailed(true); }
  }, [barber, minutes, days, today, moving]);
  useEffect(() => { void load(); }, [load, reload]);

  const byDay = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const iso of open ?? []) { const d = dateIn(iso, timezone); m.set(d, [...(m.get(d) ?? []), iso]); }
    return m;
  }, [open, timezone]);
  const shown = day && byDay.has(day) ? day : [...byDay.keys()][0] ?? null;
  // A longer service or a taken slot can make the picked time impossible: let go of it.
  useEffect(() => { if (open && value && !open.some((x) => +new Date(x) === +new Date(value))) onChange(null); }, [open, value, onChange]);

  if (failed) return <LoadError text={t("We couldn't load open times. Check your connection and try again.")} onRetry={() => void load()} />;
  if (!open) return <div className="px-4"><Skeleton className="h-[76px]" /><Skeleton className="mt-4 h-[160px]" /></div>;
  if (!shown) return <div className="mx-4 panel p-4"><p className="text-body">{t("Nothing open in the next {n} days.", { n: days })}</p>{days < 56 && <Button small variant="tinted" className="mt-3" onClick={() => setDays(days + STEP)}>{t("Look further ahead")}</Button>}</div>;

  const times = byDay.get(shown)!, groups: [string, string[]][] = [[t("Morning"), []], [t("Afternoon"), []], [t("Evening"), []]];
  for (const iso of times) { const h = parts(iso, timezone).h; groups[h < 12 ? 0 : h < 17 ? 1 : 2][1].push(iso); }
  return (
    <div>
      <div className="no-scrollbar flex gap-2 overflow-x-auto px-4" role="group" aria-label={t("Day")}>
        {Array.from({ length: days }, (_, i) => addDays(today, i)).map((d) => {
          const free = byDay.has(d), on = d === shown, [, m, n] = d.split("-").map(Number);
          return (
            <button key={d} type="button" disabled={!free} aria-pressed={on} aria-label={`${fullDay(d)}${free ? "" : `, ${t("Fully booked")}`}`} onClick={() => { setDay(d); onChange(null); }}
              className={clsx("pressable flex h-[76px] w-[62px] shrink-0 flex-col items-center justify-center rounded-[22px]", on ? "bg-ink text-paper" : free ? "glass-ctl" : "text-faint")}>
              <span className="text-footnote">{d === today ? t("Today") : dayShort(weekday(d))}</span><span className="text-title3 tabular-nums">{n}</span><span className="text-caption">{monthName(m - 1).slice(0, 3)}</span>
            </button>
          );
        })}
        {days < 56 && <button type="button" onClick={() => setDays(days + STEP)} className="pressable h-[76px] shrink-0 rounded-[22px] glass-ctl px-4 text-subhead">{t("Later")}</button>}
      </div>
      {groups.map(([name, list]) => list.length > 0 && (
        <section key={name} className="px-4 pt-5">
          <h3 className="pb-2 text-subhead text-muted">{name}</h3>
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">{list.map((iso) => {
            const on = value != null && +new Date(value) === +new Date(iso);
            return <button key={iso} type="button" aria-pressed={on} onClick={() => onChange(iso)} className={clsx("pressable min-h-[46px] rounded-full text-body tabular-nums", on ? "bg-ink text-paper" : "glass-ctl")}>{timeOf(iso, timezone)}</button>;
          })}</div>
        </section>
      ))}
    </div>
  );
}
