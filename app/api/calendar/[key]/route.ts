import { calendarOf, type Appointment, camel } from "@/lib/barbers";
import { isLang, translate } from "@/lib/i18n";
import { db, json, SECRET } from "@/lib/server";
import { NAME, SITE } from "@/lib/site";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Someone's appointments, for Apple Calendar, Google Calendar or Outlook to follow. Whoever has the address can read it, so it's long, private and can be replaced in Settings. */
export async function GET(_: Request, { params }: { params: Promise<{ key: string }> }) {
  const key = (await params).key.replace(/\.ics$/, "");
  if (!/^[0-9a-f]{64}$/.test(key)) return json({ error: "Not found" }, 404);
  const { data, error } = await db().rpc("server_calendar", { p_secret: SECRET, p_key: key });
  if (error) return json({ error: "Try again later" }, 503);
  if (!data) return json({ error: "Not found" }, 404);
  const { lang, list } = data as { lang: string; list: unknown[] };
  return new Response(calendarOf(camel(list) as Appointment[], SITE, `${NAME} ${translate(isLang(lang) ? lang : "en", "Appointments")}`), { headers: { "Content-Type": "text/calendar; charset=utf-8", "Cache-Control": "private, max-age=300", "X-Robots-Tag": "noindex" } });
}
