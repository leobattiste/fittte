import type { Metadata } from "next";
import { cache } from "react";
import { createClient } from "@supabase/supabase-js";
import { Landing } from "@/components/landing";

export const revalidate = 60;

/** The launch switch, from Admin › Launch. If it can't be read, the homepage stays as it was before launch. */
const launchState = cache(async (): Promise<{ launched: boolean; appStore: string | null }> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return { launched: false, appStore: null };
  try {
    const { data } = await createClient(url, key, { auth: { persistSession: false } }).from("app_settings").select("launched, app_store_url").abortSignal(AbortSignal.timeout(4000)).single();
    return { launched: Boolean(data?.launched), appStore: data?.app_store_url ?? null };
  } catch { return { launched: false, appStore: null }; }
});

export async function generateMetadata(): Promise<Metadata> {
  const { launched } = await launchState();
  return {
    title: "fittte | Work out with a fitness partner",
    description: `Book a fitness partner: strength, cardio, yoga, sports, dance, combat, outdoor, recovery and adaptive training, always in person.${launched ? "" : " Join the launch list to hear when booking opens."}`,
  };
}

export default async function Home() { return <Landing {...await launchState()} />; }
