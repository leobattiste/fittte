"use client";

import * as React from "react";
import { motion, useScroll, useSpring, useTransform } from "motion/react";
import { useReducedMotion } from "@/components/use-reduced-motion";

/**
 * Pinned horizontal carousel: while the page scrolls down, the section stays on screen
 * and the row of cards slides left; the page moves on once the last card is in view.
 * With reduced motion it is a normal swipeable row.
 */
export function ScrollCarousel({ header, items }: { header: React.ReactNode; items: [string, string][] }) {
  const outer = React.useRef<HTMLDivElement>(null);
  const view = React.useRef<HTMLDivElement>(null);
  const track = React.useRef<HTMLUListElement>(null);
  const reduce = useReducedMotion();
  const [dist, setDist] = React.useState(0);
  // While pinned, the row travels from "first card at the left page margin" to "last card at the right page margin".
  // A spring smooths out uneven scroll input (trackpads, flick scrolling on phones).
  const pin = useScroll({ target: outer, offset: ["start start", "end end"] }).scrollYProgress;
  const raw = useTransform(pin, [0.08, 0.92], [0, -dist]);
  const x = useSpring(raw, { stiffness: 140, damping: 30, mass: 0.6, restDelta: 0.5 });

  React.useEffect(() => {
    const measure = () => {
      if (!view.current || !track.current) return;
      setDist(Math.max(0, track.current.scrollWidth - view.current.clientWidth));
    };
    measure();
    const ro = new ResizeObserver(measure);
    if (view.current) ro.observe(view.current);
    if (track.current) ro.observe(track.current);
    return () => ro.disconnect();
  }, [reduce]);

  const cards = items.map(([name, text]) => (
    <li key={name} className="w-[280px] shrink-0 rounded-[20px] border border-line p-5 sm:w-[320px]">
      <h3 className="text-[20px] font-semibold leading-[1.25] tracking-[-0.02em]">{name}</h3>
      <p className="mt-2 text-[16px] leading-[1.6] text-charcoal-60">{text}</p>
    </li>
  ));

  if (reduce) {
    return (
      <div>
        {header}
        <div ref={view} className="mt-10 md:mt-14"><ul ref={track} className="flex snap-x gap-2.5 overflow-x-auto pb-2 [&>li]:snap-start">{cards}</ul></div>
      </div>
    );
  }
  // 1px of vertical scroll moves the row ~1px sideways, so cards pass at reading speed.
  return (
    <div ref={outer} style={{ height: `calc(100svh + ${dist}px)` }}>
      <div className="sticky top-0 flex h-[100svh] flex-col justify-center">
        {header}
        <div ref={view} className="-mx-5 mt-10 overflow-hidden sm:-mx-8 md:mt-14 lg:-mx-12">
          <motion.ul ref={track} style={{ x }} className="flex w-max gap-2.5 will-change-transform px-5 sm:px-8 lg:px-12">{cards}</motion.ul>
        </div>
      </div>
    </div>
  );
}
