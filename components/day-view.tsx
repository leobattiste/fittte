"use client";
import clsx from "clsx";
import { isUpcoming, serviceNames, type Appointment, type MyBarber } from "@/lib/barbers";
import { addDays, clock, moment, parts, t, timeOf, weekday } from "@/lib/i18n";

const PX = 1.15; // per minute
/** One day as a column of hours: appointments, breaks, time off and closed hours. */
export function DayView({ b, list, day, onOpen }: { b: MyBarber; list: Appointment[]; day: string; onOpen: (a: Appointment) => void }) {
  const tz = b.timezone, h = b.hours[weekday(day)], mins = (v: string) => { const [x, y] = v.split(":").map(Number); return x * 60 + y; };
  const start = moment(day, "00:00", tz).getTime(), end = moment(addDays(day, 1), "00:00", tz).getTime(), at = (iso: string) => Math.round((Date.parse(iso) - start) / 6e4);
  const mine = list.filter((a) => Date.parse(a.endsAt) > start && Date.parse(a.startsAt) < end && (isUpcoming(a) || ["confirmed", "completed", "no_show"].includes(a.status)));
  const off = b.timeOff.filter((o) => Date.parse(o.endsAt) > start && Date.parse(o.startsAt) < end);
  const from = Math.max(0, Math.floor(Math.min(h ? mins(h.from) : 540, ...mine.map((a) => at(a.startsAt))) / 60) * 60), to = Math.min(1440, Math.ceil(Math.max(h ? mins(h.to) : 1080, ...mine.map((a) => at(a.endsAt))) / 60) * 60);
  const block = (a: number, z: number) => ({ top: (Math.max(a, from) - from) * PX, height: Math.max((Math.min(z, to) - Math.max(a, from)) * PX, 18) });
  const now = parts(new Date(), tz), nowAt = now.date === day ? now.h * 60 + now.min : null;
  return (
    <div className="panel relative overflow-hidden" style={{ height: (to - from) * PX + 24 }}>
      <div className="absolute inset-x-0 top-3">
        {Array.from({ length: (to - from) / 60 + 1 }, (_, i) => from + i * 60).map((m) => <div key={m} className="absolute inset-x-0 flex items-start" style={{ top: (m - from) * PX }}><span className="w-[64px] shrink-0 -translate-y-2 pr-2 text-right text-caption tabular-nums text-muted">{clock(Math.floor(m / 60) % 24, 0)}</span><span className="mt-px h-px flex-1 bg-line" /></div>)}
        <div className="absolute inset-y-0 left-[72px] right-3">
          {!h && <p className="absolute left-3 top-3 text-subhead text-muted">{t("Closed")}</p>}
          {[...(h ? [[from, mins(h.from), ""], [mins(h.to), to, ""], ...h.breaks.map((x) => [mins(x.from), mins(x.to), t("Break")])] : []), ...off.map((o) => [at(o.startsAt), at(o.endsAt), o.note || t("Time off")])].map(([a, z, name], i) => Number(z) > Number(a) && Number(z) > from && Number(a) < to && <div key={i} className="absolute inset-x-0 overflow-hidden rounded-[12px] bg-chip px-3 py-1 text-footnote text-muted" style={block(Number(a), Number(z))}>{name}</div>)}
          {mine.map((a) => { const s = block(at(a.startsAt), at(a.endsAt)); return (
            <button key={a.id} type="button" onClick={() => onOpen(a)} className={clsx("pressable absolute inset-x-0 overflow-hidden rounded-[14px] px-3 text-left text-footnote", s.height >= 34 ? "py-1.5" : "py-0", a.status === "requested" || a.status === "held" ? "bg-paper shadow-[inset_0_0_0_1.5px_rgb(var(--warn))]" : a.status === "confirmed" ? "bg-ink text-paper" : "bg-fill text-ink")} style={{ top: s.top + 1, height: s.height - 2 }}>
              <span className="block truncate text-subhead font-semibold">{a.peer.name}</span>{s.height >= 40 && <span className="block truncate opacity-80">{timeOf(a.startsAt, tz)} · {serviceNames(a)}</span>}</button>); })}
          {nowAt != null && nowAt >= from && nowAt <= to && <div className="pointer-events-none absolute -left-1 right-0 h-0.5 bg-alert" style={{ top: (nowAt - from) * PX }} aria-hidden />}
        </div>
      </div>
    </div>
  );
}
