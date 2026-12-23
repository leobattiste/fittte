"use client";

import * as React from "react";
import { motion, useInView } from "motion/react";
import { useReducedMotion } from "@/components/use-reduced-motion";
import clsx from "clsx";

const ease = [0.42, 0, 0, 1] as const;

/* ---------- odometer ---------- */

function Reel({ digit, lh, delay }: { digit: number; lh: number; delay: number }) {
  return (
    <span className="inline-block overflow-hidden align-top" style={{ height: lh }}>
      <motion.span className="flex flex-col" initial={{ y: 0 }} animate={{ y: -digit * lh }} transition={{ duration: 1.6, ease: [0.16, 1, 0.3, 1], delay }}>
        {Array.from({ length: 10 }).map((_, d) => (
          <span key={d} className="block" style={{ height: lh, lineHeight: `${lh}px` }}>{d}</span>
        ))}
      </motion.span>
    </span>
  );
}

function Odometer({ value, size, run, prefix }: { value: number; size: number; run: boolean; prefix?: string }) {
  const lh = Math.round(size * 1.1);
  return (
    <span className="inline-flex tabular-nums" style={{ fontSize: size, height: lh, lineHeight: `${lh}px` }} role="img" aria-label={`${prefix ?? ""}${value}`}>
      <span aria-hidden className="inline-flex select-none">
        {prefix && <span>{prefix}</span>}
        {String(value).split("").map((c, i) => <Reel key={i} digit={run ? Number(c) : 0} lh={lh} delay={0.4 + i * 0.08} />)}
      </span>
    </span>
  );
}

function useShow() {
  const ref = React.useRef<HTMLDivElement>(null);
  const inView = useInView(ref, { once: true, amount: 0.3 });
  const reduce = useReducedMotion();
  return { ref, on: inView || !!reduce, reduce: !!reduce };
}

const rise = (on: boolean, delay = 0, y = 40) => ({
  initial: { opacity: 0, y },
  animate: on ? { opacity: 1, y: 0 } : {},
  transition: { duration: 0.9, ease, delay },
});

/* ---------- visuals ---------- */

export function ServicesVisual() {
  const { ref, on } = useShow();
  const rows = [["Weightlifting", "$22/hr"], ["Running", "$18/hr"], ["Yoga", "$15/hr"]];
  return (
    <div ref={ref} className="relative mt-16 w-[min(380px,74vw)]">
      <motion.div {...rise(on, 0.2, 20)} className="absolute -right-2 -top-16 z-10 rounded-[16px] border border-line bg-cream px-5 py-3.5 md:-right-12">
        <div className="font-semibold"><Odometer value={48} size={36} run={on} /></div>
        <p className="mt-0.5 text-body text-charcoal-60">sessions done, 4.9 average</p>
      </motion.div>
      <motion.div {...rise(on)} className="rounded-[20px] border border-line bg-cream p-5">
        <p className="text-[18px] font-semibold">Nancy Jose</p>
        <p className="text-body text-charcoal-60">Strength training, Cardio · Orlando, FL</p>
        <ul className="mt-3">
          {rows.map(([l, v], i) => (
            <motion.li key={l} {...rise(on, 0.4 + i * 0.1, 12)} className="flex items-center justify-between border-t border-line py-2.5 text-[16px]">
              <span>{l}</span><span className="text-charcoal-60">{v}</span>
            </motion.li>
          ))}
        </ul>
        <motion.div {...rise(on, 0.8, 10)} className="mt-3 flex h-[46px] items-center justify-center rounded-full bg-forest text-[16px] text-cream">Book Nancy</motion.div>
      </motion.div>
    </div>
  );
}

export function MessagesVisual() {
  const { ref, on, reduce } = useShow();
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (!on) return;
    if (reduce) { setStep(4); return; }
    const t = [700, 1500, 2600, 3400].map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => t.forEach(clearTimeout);
  }, [on, reduce]);
  const bubble = "max-w-[78%] rounded-[20px] px-3.5 py-2 text-[16px]";
  return (
    <motion.div ref={ref} {...rise(on)} className="w-[min(400px,78vw)] rounded-[20px] border border-line bg-cream p-4">
      <div className="flex items-center gap-3 rounded-[16px] border border-line p-2.5">
        <span className="h-9 w-9 rounded-full" style={{ background: "linear-gradient(135deg,#3B5BDB,#7048E8)" }} />
        <div><p className="text-[16px] font-semibold leading-5">Leo</p><p className="text-body text-charcoal-60">{step === 2 ? "typing…" : "In this chat now"}</p></div>
      </div>
      <div className="mt-3 flex min-h-[176px] flex-col gap-2">
        {step >= 1 && <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={clsx(bubble, "self-end bg-forest text-cream")}>Want to hit legs Saturday morning?</motion.p>}
        {step === 2 && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="flex h-[36px] items-center gap-1 self-start rounded-[20px] border border-line px-4">
            <span className="typing-dot h-1.5 w-1.5 rounded-full bg-charcoal" /><span className="typing-dot h-1.5 w-1.5 rounded-full bg-charcoal" /><span className="typing-dot h-1.5 w-1.5 rounded-full bg-charcoal" />
          </motion.div>
        )}
        {step >= 3 && (
          <div className="flex flex-col items-start">
            <motion.p initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className={clsx(bubble, "border border-line")}>Yes! 9am at the gym on Mills?</motion.p>
            {step >= 4 && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.5, duration: 0.5 }} className="-mt-1.5 ml-2 flex h-7 items-center rounded-full border border-line bg-cream px-2 text-[14px]">❤️</motion.span>}
          </div>
        )}
        {step >= 4 && <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="self-end text-body text-charcoal-60">Seen</motion.p>}
      </div>
    </motion.div>
  );
}

export function PostsVisual() {
  const { ref, on, reduce } = useShow();
  const [liked, setLiked] = React.useState(false);
  React.useEffect(() => {
    if (!on) return;
    if (reduce) { setLiked(true); return; }
    const t = setTimeout(() => setLiked(true), 1800);
    return () => clearTimeout(t);
  }, [on, reduce]);
  return (
    <motion.div ref={ref} {...rise(on)} className="w-[min(360px,74vw)] rounded-[20px] border border-line bg-cream p-3">
      <div className="flex items-center gap-3 pb-3">
        <span className="h-9 w-9 shrink-0 rounded-full" style={{ background: "linear-gradient(135deg,#E8590C,#D6336C)" }} />
        <div className="min-w-0"><p className="text-[15px] font-semibold leading-5">Nancy Jose</p><p className="text-[13px] text-charcoal-60">@nancy10 · 3h</p></div>
      </div>
      <div className="relative aspect-[4/5] overflow-hidden rounded-[14px]" style={{ background: "linear-gradient(160deg,#2b2b2b,#6b6b6b)" }}>
        <div className="absolute inset-x-0 bottom-3 flex justify-center"><div className="flex items-center gap-1 rounded-full bg-black/35 px-2 py-1.5">
          <span className="h-1.5 w-4 rounded-full bg-white" /><span className="h-1.5 w-1.5 rounded-full bg-white opacity-60" /><span className="h-1.5 w-1.5 rounded-full bg-white opacity-60" />
        </div></div>
      </div>
      <div className="mt-2 flex items-center gap-4 px-1">
        <motion.svg viewBox="0 0 24 24" className="h-6 w-6" animate={liked ? { scale: [1, 1.3, 1] } : {}} transition={{ duration: 0.4 }}
          fill={liked ? "#E5484D" : "none"} stroke={liked ? "#E5484D" : "currentColor"} strokeWidth="1.6"><path d="M12 20s-7-4.4-9.2-8.6C1.2 8.3 3 4.5 6.6 4.5c2 0 3.5 1.2 4.4 2.6.9-1.4 2.4-2.6 4.4-2.6 3.6 0 5.4 3.8 3.8 6.9C19 15.6 12 20 12 20z" /></motion.svg>
        <svg viewBox="0 0 24 24" className="h-6 w-6" fill="none" stroke="currentColor" strokeWidth="1.6"><path d="M4 5h16v11H9l-5 4z" /></svg>
      </div>
      <p className="mt-2 px-1 text-[15px] font-semibold"><Odometer value={liked ? 25 : 24} size={15} run={on} /> likes</p>
      <p className="px-1 text-[15px]">Saturday squats with a new partner.</p>
    </motion.div>
  );
}

function useSteps(on: boolean, reduce: boolean, times: number[]) {
  const [step, setStep] = React.useState(0);
  React.useEffect(() => {
    if (!on) return;
    if (reduce) { setStep(times.length); return; }
    const t = times.map((ms, i) => setTimeout(() => setStep(i + 1), ms));
    return () => t.forEach(clearTimeout);
  }, [on, reduce]); // eslint-disable-line react-hooks/exhaustive-deps
  return step;
}

function Tick({ on, delay }: { on: boolean; delay: number }) {
  return (
    <motion.span className="grid h-5 w-5 shrink-0 place-items-center rounded-full bg-forest text-cream" initial={{ scale: 0 }} animate={on ? { scale: 1 } : {}}
      transition={{ type: "spring", bounce: 0.5, duration: 0.5, delay }}>
      <svg viewBox="0 0 12 12" className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2.5 6.2l2.3 2.3 4.7-5" /></svg>
    </motion.span>
  );
}

export function PartnerJourneyVisual() {
  const { ref, on, reduce } = useShow();
  const step = useSteps(on, reduce, [2200]);
  const rows = [["Profile", "3 categories, $22/hr"], ["Payouts", "Connected"], ["Partner fee", "$39 paid"]];
  return (
    <div ref={ref} className="relative mt-14 w-[min(380px,74vw)]">
      <motion.div {...rise(on, 0.2, 20)} className="absolute -right-2 -top-12 z-10 flex h-[46px] items-center gap-2 rounded-full border border-line bg-cream px-4 text-[16px] md:-right-10">
        <span className={clsx("h-2.5 w-2.5 rounded-full transition-colors duration-500", step ? "bg-money" : "bg-clay")} />
        {step ? "Live" : "Draft"}
      </motion.div>
      <motion.div {...rise(on)} className="rounded-[20px] border border-line bg-cream p-5">
        <p className="text-[18px] font-semibold">Nancy Jose</p>
        <p className="text-body text-charcoal-60">@nancy10</p>
        <ul className="mt-3">
          {rows.map(([l, v], i) => (
            <motion.li key={l} {...rise(on, 0.35 + i * 0.09, 12)} className="flex items-center justify-between gap-3 border-t border-line py-2.5 text-[16px]">
              <span className="flex items-center gap-2.5"><Tick on={on} delay={0.9 + i * 0.35} />{l}</span>
              <span className="text-charcoal-60">{v}</span>
            </motion.li>
          ))}
        </ul>
      </motion.div>
    </div>
  );
}

export function ClientJourneyVisual() {
  const { ref, on, reduce } = useShow();
  const step = useSteps(on, reduce, [1100, 2200, 3200]);
  const hours = [1, 2, 3];
  return (
    <motion.div ref={ref} {...rise(on)} className="w-[min(380px,78vw)] rounded-[20px] border border-line bg-cream p-5">
      <p className="text-[18px] font-semibold">Weightlifting</p>
      <p className="text-body text-charcoal-60">Nancy Jose · $22/hr · In person</p>
      <div className="mt-4 grid grid-cols-3 gap-2">
        {hours.map((h) => (
          <span key={h} className={clsx("flex h-[46px] items-center justify-center rounded-full border text-[16px] transition-colors duration-300", step >= 1 && h === 2 ? "border-forest bg-forest text-cream" : "border-line")}>{h} hr</span>
        ))}
      </div>
      <div className="mt-3 flex h-[46px] items-center justify-between rounded-full border border-line px-4 text-[16px]">
        <span>Saturday, 9:00 AM</span>
        <span className={clsx("text-charcoal-60 transition-opacity duration-300", step >= 2 ? "opacity-100" : "opacity-0")}>Accepted</span>
      </div>
      <div className={clsx("mt-3 flex h-[46px] items-center justify-center rounded-full border text-[16px] transition-colors duration-300", step >= 3 ? "border-line text-charcoal" : "border-forest bg-forest text-cream")}>
        {step >= 3 ? "Paid in the app, straight to your partner" : `Request${step >= 1 ? " · $44" : ""}`}
      </div>
    </motion.div>
  );
}

/* ---------- row ---------- */

export interface FeatureUIRowProps {
  title: string;
  body: React.ReactNode;
  visual: React.ReactNode;
  /** put the visual on the left on wide screens */
  reverse?: boolean;
  className?: string;
}

/** Light gray bordered panel that holds an animated mock. */
export function VisualPanel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div aria-hidden className={clsx("relative flex w-full items-center justify-center overflow-hidden rounded-[20px] border border-line bg-cream-200 px-5 py-14 md:aspect-[7/5] md:py-0", className)}>{children}</div>;
}

export function FeatureUIRow({ title, body, visual, reverse, className }: FeatureUIRowProps) {
  return (
    <div className={clsx("grid w-full items-center gap-8 md:gap-14", reverse ? "md:grid-cols-[minmax(0,7fr)_minmax(0,5fr)]" : "md:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]", className)}>
      <div className={clsx("max-w-[460px]", reverse && "md:order-2")}>
        <h3 className="text-[28px] font-semibold leading-[1.15] tracking-[-0.03em]">{title}</h3>
        {typeof body === "string" ? <p className="mt-3 text-[16px] leading-[1.6] text-charcoal-60">{body}</p> : <div className="mt-3">{body}</div>}
      </div>
      <div aria-hidden className={clsx("relative flex w-full items-center justify-center overflow-hidden rounded-[20px] border border-line bg-cream-200 px-5 py-14 md:aspect-[7/5] md:py-0", reverse && "md:order-1")}>
        {visual}
      </div>
    </div>
  );
}

export default FeatureUIRow;
