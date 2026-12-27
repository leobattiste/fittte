"use client";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { Skeleton } from "@/components/ui";
import { useWorks } from "@/lib/mode";
import { useApp } from "@/lib/store";

/** Where Haircutte opens, from the Home Screen or after signing in: a barber's Dashboard, or Barbers for everyone else. */
export default function Home() {
  const router = useRouter(), { ready, me } = useApp(), works = useWorks(me);
  useEffect(() => { if (ready) router.replace(works ? "/dashboard" : "/barbers"); }, [ready, works, router]);
  return <div className="px-4 pt-4"><Skeleton className="h-[230px]" /></div>;
}
