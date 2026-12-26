"use client";
import { useParams } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { Gallery, PhotoGrid } from "@/components/gallery";
import { Empty, LoadError, Sheet, Skeleton } from "@/components/ui";
import { getBarber, photosOf, type BarberDetail } from "@/lib/barbers";
import { t } from "@/lib/i18n";
import { useApp } from "@/lib/store";

/** Every photo a barber has. Tap one to see it big. */
export default function Photos() {
  const who = decodeURIComponent(String(useParams().username));
  const { ready } = useApp();
  const [b, setB] = useState<BarberDetail | null | undefined>(undefined), [failed, setFailed] = useState(false), [photo, setPhoto] = useState<number | null>(null);
  const load = useCallback(async () => { setFailed(false); try { setB(await getBarber(who)); } catch { setFailed(true); } }, [who]);
  useEffect(() => { if (ready) void load(); }, [ready, load]);
  if (failed) return <LoadError text={t("We couldn't load this page. Check your connection and try again.")} onRetry={() => void load()} />;
  if (b === undefined) return <div className="grid grid-cols-3 gap-1.5 px-4">{[0, 1, 2, 3, 4, 5].map((i) => <Skeleton key={i} className="aspect-square !rounded-[14px]" />)}</div>;
  const photos = b ? photosOf(b) : [];
  if (!b || !photos.length) return <Empty page title={t("No photos yet.")} text={t("The link may be old, or the barber may have closed their page.")} />;
  const alt = t("A cut by {name}", { name: b.name }), urls = photos.map((p) => p.url);
  return (
    <>
      <h1 className="sr-only">{t("Photos by {name}", { name: b.name })}</h1>
      <PhotoGrid photos={urls} alt={alt} onOpen={setPhoto} />
      <Sheet open={photo !== null} onClose={() => setPhoto(null)} title={(photo !== null && photos[photo].caption) || b.name}>{photo !== null && <Gallery key={photo} start={photo} photos={urls} alt={alt} photoClass="aspect-[4/5] max-h-[70dvh]" />}</Sheet>
    </>
  );
}
