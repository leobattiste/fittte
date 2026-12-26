"use client";
import { useState } from "react";
import { addTimeOff, addWalkIn, minutesOf, moveAppointment, offerName, serviceNames, type Appointment, type MyBarber } from "@/lib/barbers";
import { dollars } from "@/lib/format";
import { addDays, clockText, dateIn, lengthText, moment, parts, t, whenText } from "@/lib/i18n";
import { useApp } from "@/lib/store";
import { Button, Group, Row, Segmented, Sheet } from "./ui";

const two = (n: number) => String(n).padStart(2, "0");
/** The next quarter hour, on the shop's clock. */
export const nextQuarter = (tz: string) => { const p = parts(Math.ceil((Date.now() + 6e4) / 9e5) * 9e5, tz); return { date: p.date, time: `${two(p.h)}:${two(p.min)}` }; };
export const TIMES = Array.from({ length: 96 }, (_, i) => `${two(Math.floor(i / 4))}:${two((i % 4) * 15)}`);

export function DateTime({ date, time, onDate, onTime, label = t("Date"), timeLabel = t("Time") }: { date: string; time: string; onDate: (v: string) => void; onTime: (v: string) => void; label?: string; timeLabel?: string }) {
  return (
    <div className="flex gap-2">
      <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{label}</span><input type="date" value={date} onChange={(e) => onDate(e.target.value)} className="field" /></label>
      <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{timeLabel}</span><select value={time} onChange={(e) => onTime(e.target.value)} className="field">{(TIMES.includes(time) ? TIMES : [time, ...TIMES]).map((x) => <option key={x} value={x}>{clockText(x)}</option>)}</select></label>
    </div>
  );
}

/** A barber can move someone to any free moment, also outside opening hours. The client is told. */
export function MoveSheet({ a, onClose, onDone }: { a: Appointment; onClose: () => void; onDone: () => void }) {
  const { showToast } = useApp();
  const p = parts(a.startsAt, a.timezone);
  const [date, setDate] = useState(p.date), [time, setTime] = useState(`${two(p.h)}:${two(p.min)}`), [busy, setBusy] = useState(false);
  const go = async () => { setBusy(true); try { await moveAppointment(a.id, moment(date, time, a.timezone).toISOString()); showToast(a.walkIn ? t("Moved") : t("Moved. We told {name}.", { name: a.peer.name.split(" ")[0] })); onClose(); onDone(); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } };
  return (
    <Sheet open onClose={onClose} title={t("Move appointment")} detent="auto">
      <div className="px-4"><p className="px-4 pb-4 text-subhead text-muted">{a.peer.name}, {serviceNames(a)}, {lengthText(minutesOf(a))}. {t("Now")}: {whenText(a.startsAt, a.timezone)}</p>
        <DateTime date={date} time={time} onDate={setDate} onTime={setTime} />
        <Button className="mt-5 w-full" disabled={!date || busy} onClick={() => void go()}>{busy ? t("One moment…") : t("Move")}</Button></div>
    </Sheet>
  );
}

export function WalkInSheet({ b, onClose, onDone, day }: { b: MyBarber; onClose: () => void; onDone: () => void; day?: string }) {
  const { showToast } = useApp();
  const now = nextQuarter(b.timezone);
  const [name, setName] = useState(""), [picked, setPicked] = useState<string[]>([]), [date, setDate] = useState(day && day >= now.date ? day : now.date), [time, setTime] = useState(now.time), [busy, setBusy] = useState(false);
  const active = b.services.filter((s) => s.active);
  const go = async () => { setBusy(true); try { await addWalkIn(name, picked, moment(date, time, b.timezone).toISOString()); showToast(t("Added")); onClose(); onDone(); } catch (e) { showToast((e as Error).message); } finally { setBusy(false); } };
  return (
    <Sheet open onClose={onClose} title={t("Add walk-in")}>
      <div className="px-4"><label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Name, optional")}</span><input value={name} onChange={(e) => setName(e.target.value.slice(0, 60))} className="field" autoComplete="off" /></label></div>
      <Group header={t("Services")}>{active.map((s) => { const on = picked.includes(s.id); return <button key={s.id} type="button" aria-pressed={on} onClick={() => setPicked(on ? picked.filter((x) => x !== s.id) : [...picked, s.id])} className="block w-full text-left"><Row label={offerName(s.name)} sub={`${dollars(s.priceCents)} · ${lengthText(s.minutes)}`} right={<span aria-hidden className={`grid h-6 w-6 place-items-center rounded-full text-footnote ${on ? "bg-ink text-paper" : "bg-chip"}`}>{on ? "✓" : ""}</span>} /></button>; })}</Group>
      <div className="px-4 pt-7"><DateTime date={date} time={time} onDate={setDate} onTime={setTime} />
        <Button className="mt-5 w-full" disabled={!picked.length || busy} onClick={() => void go()}>{busy ? t("One moment…") : t("Add to calendar")}</Button></div>
    </Sheet>
  );
}

/** Lunch, an errand, or two weeks away. Nobody can book that time. */
export function TimeOffSheet({ b, onClose, onDone, day }: { b: MyBarber; onClose: () => void; onDone: () => void; day?: string }) {
  const { showToast } = useApp();
  const now = nextQuarter(b.timezone), first = day && day >= now.date ? day : now.date;
  const [kind, setKind] = useState<"hours" | "days">("hours"), [date, setDate] = useState(first), [from, setFrom] = useState(now.time), [to, setTo] = useState(TIMES[Math.min(TIMES.indexOf(now.time) + 4, 95)]), [last, setLast] = useState(first), [note, setNote] = useState(""), [busy, setBusy] = useState(false);
  const go = async () => {
    setBusy(true);
    const [s, e] = kind === "hours" ? [moment(date, from, b.timezone), moment(date, to, b.timezone)] : [moment(date, "00:00", b.timezone), moment(addDays(last < date ? date : last, 1), "00:00", b.timezone)];
    try { await addTimeOff(s.toISOString(), e.toISOString(), note); showToast(t("Time blocked")); onClose(); onDone(); } catch (x) { showToast((x as Error).message); } finally { setBusy(false); }
  };
  const pick = (label: string, v: string, set: (x: string) => void) => <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{label}</span><select value={v} onChange={(e) => set(e.target.value)} className="field">{TIMES.map((x) => <option key={x} value={x}>{clockText(x)}</option>)}</select></label>;
  const dayInput = (label: string, v: string, set: (x: string) => void) => <label className="min-w-0 flex-1"><span className="block px-4 pb-2 text-subhead text-muted">{label}</span><input type="date" min={dateIn(new Date(), b.timezone)} value={v} onChange={(e) => set(e.target.value)} className="field" /></label>;
  return (
    <Sheet open onClose={onClose} title={t("Block time")} detent="auto">
      <div className="space-y-4 px-4">
        <Segmented label={t("Block time")} value={kind} onChange={setKind} options={[{ value: "hours", label: t("Some hours") }, { value: "days", label: t("Whole days") }]} />
        {kind === "hours" ? <>{dayInput(t("Date"), date, setDate)}<div className="flex gap-2">{pick(t("From"), from, setFrom)}{pick(t("To"), to, setTo)}</div></> : <div className="flex gap-2">{dayInput(t("First day"), date, setDate)}{dayInput(t("Last day"), last < date ? date : last, setLast)}</div>}
        <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Note, only you see it")}</span><input value={note} onChange={(e) => setNote(e.target.value.slice(0, 80))} className="field" /></label>
        <Button className="w-full" disabled={!date || busy || (kind === "hours" && to <= from)} onClick={() => void go()}>{busy ? t("One moment…") : t("Block time")}</Button>
      </div>
    </Sheet>
  );
}
