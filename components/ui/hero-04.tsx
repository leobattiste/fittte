"use client";

import * as React from "react";
import { cn } from "@/lib/utils";
import { Cta, type CtaProps } from "@/components/ui/hero-04-utils/cta";
import { ArtCollage } from "@/components/ui/hero-04-utils/art-collage";
import "./hero-04.css";

export interface Hero04Props {
  title: string;
  washImage?: string;
  titleLine2?: string;
  description: string;
  primaryImage: string;
  secondaryImage: string;
  primaryAlt?: string;
  secondaryAlt?: string;
  animation?: "none" | "subtle";
  primaryCTA: CtaProps;
  secondaryCTA?: CtaProps;
  variant?: "standard" | "compact";
  note?: string;
}

const variantStyles = {
  standard: {
    section: "py-14 sm:py-20 lg:py-24",
    title: "text-[35px] md:text-[45px]",
    description: "w-full text-[17px]",
    header: "gap-5",
    grid: "gap-10 lg:gap-16",
  },
  compact: {
    section: "py-10 sm:py-14",
    title: "text-[35px] md:text-[45px]",
    description: "w-full text-[17px]",
    header: "gap-4",
    grid: "gap-8 lg:gap-12",
  },
} as const;

export function Hero04({
  title, titleLine2, description, primaryImage, secondaryImage,
  primaryAlt = "", secondaryAlt = "", animation = "none", primaryCTA,
  secondaryCTA, variant = "standard", note,
}: Readonly<Hero04Props>) {
  const vs = variantStyles[variant];
  return (
    <section className="relative isolate w-full overflow-hidden bg-paper">
      <div className={cn("relative z-10 mx-auto grid w-full max-w-[1200px] lg:max-w-none grid-cols-1 items-center px-5 sm:px-8 lg:grid-cols-2 lg:px-12", vs.section, vs.grid)} data-hero-animation={animation}>
        <div className={cn("hero-04-copy flex min-w-0 flex-col items-start", vs.header)}>
          <h1 className={cn("w-full font-sans font-semibold leading-[1.1] tracking-[-0.04em] text-ink", vs.title)}>
            {title}{titleLine2 && <><br />{titleLine2}</>}
          </h1>
          <p className={cn("leading-[1.55] text-ink", vs.description)}>{description}</p>
          {(primaryCTA.ctaEnabled || secondaryCTA?.ctaEnabled) && (
            <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2">
              <Cta cta={primaryCTA} />
              {secondaryCTA && <Cta cta={{ ...secondaryCTA, variant: secondaryCTA.variant ?? "link" }} />}
            </div>
          )}
          {note && <p className="text-[17px] text-ink">{note}</p>}
        </div>
        <div className="hero-04-media min-w-0 w-full">
          <ArtCollage primaryImage={primaryImage} secondaryImage={secondaryImage} primaryAlt={primaryAlt} secondaryAlt={secondaryAlt} />
        </div>
      </div>
    </section>
  );
}
export default Hero04;
