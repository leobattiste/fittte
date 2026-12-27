import { errText, getSupabase } from "./supabase";
import { SITE } from "./site";

const rpc = async <T,>(name: string, args: Record<string, unknown> = {}): Promise<T> => { const { data, error } = await getSupabase()!.rpc(name, args); if (error) throw new Error(errText(error)); return data as T; };
/** The private address of someone's own calendar. `again` makes a new one, and the old one stops working. */
export const calendarAddress = async (again = false) => `${SITE}/api/calendar/${await rpc<string>("calendar_feed", { p_reset: again })}.ics`;
export const sendFeedback = (kind: "problem" | "idea", body: string) => rpc<void>("send_feedback", { p_kind: kind, p_body: body });
export const myData = () => rpc<Record<string, unknown>>("my_data");
export const appStoreLink = () => rpc<string | null>("app_store_link");
