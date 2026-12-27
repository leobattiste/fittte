"use client";
import Link from "next/link";
import { useMemo } from "react";
import { DesignCanvas, usePhoto } from "@/components/design-canvas";
import { Empty, linkButton, LoadError, Skeleton } from "@/components/ui";
import { t } from "@/lib/i18n";
import { TOOLS, type Design, type Look, type Tool } from "@/lib/studio";
import { useStudio } from "@/lib/use-studio";

/** Everything Studio can make, already filled in from their page. */
export default function Studio() {
  const { site, shop, failed, load } = useStudio(), kit = site?.kit;
  const url = shop?.photos[Number(kit?.photo ?? 0)] ?? shop?.photos[0] ?? null, photo = usePhoto(url);
  const base = useMemo(() => (site && shop ? { shop, kit: site.kit, look: (site.kit.look ?? "light") as Look, accent: site.accent, photo } : null), [site, photo]); // eslint-disable-line react-hooks/exhaustive-deps
  if (failed) return <LoadError text={t("We couldn't load Studio. Check your connection and try again.")} onRetry={() => void load()} />;
  if (site === null) return <Empty page title={t("Studio is for barbers")} text={t("Start your barber page and everything here fills itself in.")} action={<Link href="/apply" className={linkButton.filled}>{t("Join as a barber")}</Link>} />;
  if (!base) return <div className="grid grid-cols-2 gap-2.5 px-4 lg:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[220px]" />)}</div>;
  return <><h1 className="sr-only">{t("Studio")}</h1><div className="grid grid-cols-2 gap-2.5 px-4 lg:grid-cols-4">{TOOLS.map((x) => <Tile key={x.kind} tool={x} base={base} />)}</div></>;
}
function Tile({ tool, base }: { tool: Tool; base: Omit<Design, "tool"> }) {
  const design = useMemo(() => ({ ...base, tool }), [base, tool]), side = tool.sides[0], wide = side.w > side.h;
  return (
    <Link href={`/dashboard/studio/${tool.kind}`} className="card block min-w-0 p-3 transition-opacity active:opacity-60">
      <div className="grid h-[150px] place-items-center rounded-[16px] bg-fill p-3"><DesignCanvas side={side} design={design} label="" className={`block rounded-[6px] shadow-[0_2px_10px_rgba(0,0,0,.18)] ${wide ? "w-full" : "h-full max-h-[126px] w-auto"}`} /></div>
      <h2 className="mt-3 text-headline">{t(tool.title)}</h2><p className="mt-0.5 text-subhead text-muted">{t(tool.about)}</p>
    </Link>
  );
}
