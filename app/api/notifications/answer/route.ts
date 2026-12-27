import { isLang, translate } from "@/lib/i18n";
import { readNote } from "@/lib/sealed";
import { db, json, SECRET } from "@/lib/server";

export const runtime = "nodejs";

/** Accept or Decline pressed on a notification in the browser. The note inside it says who may answer which request, until it starts. */
export async function POST(req: Request) {
  const { note, accept, lang } = (await req.json().catch(() => ({}))) as { note?: unknown; accept?: unknown; lang?: unknown };
  const say = (s: string) => translate(isLang(lang) ? lang : "en", s), who = readNote("answer", note);
  if (!who || typeof accept !== "boolean") return json({ error: say("This request can't be answered from here anymore.") }, 403);
  const { error } = await db().rpc("server_answer_request", { p_secret: SECRET, p_user: who[0], p_id: who[1], p_accept: accept });
  // A raised exception is a sentence for people ("This request can't be accepted anymore").
  if (error) return json({ error: error.code === "P0001" ? say(error.message) : say("Something went wrong. Try again.") }, 409);
  return json({ text: say(accept ? "Accepted" : "Declined") });
}
