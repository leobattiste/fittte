import type { Metadata } from "next";
import { createClient } from "@supabase/supabase-js";
import { Landing } from "@/components/landing";

export const revalidate = 60;
export const metadata: Metadata = { title: "Haitian Barbers | Find and book a Haitian barber", description: "See real cuts, prices and open times from licensed Haitian barbers, and book in a minute. Starting in Orlando, Florida." };

/** The App Store address from Admin. The button stays hidden until there is one. */
async function appStore(): Promise<string | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try { return (await createClient(url, key, { auth: { persistSession: false } }).from("app_settings").select("app_store_url").abortSignal(AbortSignal.timeout(4000)).single()).data?.app_store_url ?? null; } catch { return null; }
}
export default async function Home() { return <Landing appStore={await appStore()} />; }
