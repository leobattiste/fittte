/** Turns an in-app notification into a short email or phone alert, in the member's language. One link back. */
import { exactWhen, isLang, translate, type Lang } from "./i18n";
import { NAME, SITE } from "./site";

export interface EmailNotice { kind: string; body: string | null; amount_cents: number | null; thread_id: string | null; name: string | null; actor: string | null; lang?: string | null }
export interface Composed { subject: string; text: string; link: string }

/** What happened, who did it, and where it leads. {who} {what} {when} {amount} are filled in. Also used for the Notifications page. */
export const EVENTS: Record<string, { title: string; text: string; to: "appointment" | "today" | "admin" | "sold" | "gifts" | "barber" | "clients" | "subs" }> = {
  requested: { title: "{who} wants to book you", text: "{what}, {when}. Accept or decline it in your Dashboard.", to: "today" },
  booked: { title: "{who} booked you", text: "{what}, {when}. It's in your calendar.", to: "today" },
  confirmed: { title: "Your appointment is confirmed", text: "{what} with {who}, {when}. Your {amount} deposit is paid.", to: "appointment" },
  accepted: { title: "{who} accepted your appointment", text: "{what}, {when}. See you there.", to: "appointment" },
  accepted_deposit: { title: "{who} accepted. Pay your deposit", text: "{what}, {when}. Pay the {amount} deposit to keep this time.", to: "appointment" },
  declined: { title: "{who} can't take your appointment", text: "{what}, {when}. Pick another time or another barber.", to: "appointment" },
  cancelled: { title: "{who} cancelled an appointment", text: "{what}, {when}.", to: "appointment" },
  moved: { title: "{who} moved an appointment", text: "{what} is now {when}.", to: "appointment" },
  completed: { title: "How was your cut?", text: "{what} with {who} is done. Rate it to help others find a good barber.", to: "appointment" },
  no_show: { title: "You missed an appointment", text: "{who} marked {what}, {when}, as missed.", to: "appointment" },
  refunded: { title: "Your deposit was refunded", text: "{amount} for {what} is on its way back to your card. Banks take 5 to 10 days.", to: "appointment" },
  unavailable: { title: "An appointment was cancelled", text: "{what}, {when}, can't go ahead because the other account was closed. A deposit you paid is refunded in full.", to: "appointment" },
  reminder: { title: "Your appointment is coming up", text: "{what} with {who}, {when}.", to: "appointment" },
  new_barber: { title: "New barber: {who}", text: "{who} just published their page. Have a look at it in Admin.", to: "admin" },
  plan_trial: { title: "Your free days end soon", text: "Your card will be charged on {when}. You can cancel your plan in Membership.", to: "today" },
  plan_ended: { title: "Your page is hidden", text: "Your plan has ended. Your page, photos and reviews are still there.", to: "today" },
  offer: { title: "{who} has an offer for you", text: "{what}. See it on their page and book a time.", to: "barber" },
  gift_sold: { title: "{who} bought a gift card", text: "{amount}, for your shop. The money is on its way to your balance.", to: "sold" },
  gift_used: { title: "Your gift card was used", text: "{who} took {amount} off your gift card.", to: "gifts" },
  gift_refunded: { title: "Your gift card was refunded", text: "{amount} for {what} is on its way back to the card that paid. Banks take 5 to 10 days.", to: "gifts" },
  sub_started: { title: "{who} subscribed", text: "{what}, {amount} a month. The money is on its way to your balance.", to: "clients" },
  sub_stopped: { title: "{who} won't renew their subscription", text: "{what} ends when the month they paid for is over.", to: "clients" },
  sub_ended: { title: "{who}'s subscription ended", text: "{what} is over. You can still book and message each other.", to: "clients" },
  sub_failed: { title: "Your subscription payment didn't go through", text: "{what} with {who}, {amount}. Update your card to keep using it.", to: "subs" },
  sub_not_renewing: { title: "Your subscription won't renew", text: "{what} with {who} ends when the month you paid for is over. You won't be charged again.", to: "subs" },
  sub_over: { title: "Your subscription ended", text: "{what} with {who} is over. You won't be charged again.", to: "subs" },
  live: { title: "Your page is live", text: "Clients can find and book you now. Share your booking link.", to: "today" },
};
export const readBody = (body: string | null) => { const [event = "", what = "", id = "", when = "", tz = ""] = (body ?? "").split("|"); return { event, what, id, when, tz: tz || "America/New_York" }; };
const PATH = { appointment: "/appointments", today: "/dashboard", admin: "/admin", sold: "/dashboard/gifts", gifts: "/settings/gifts", clients: "/dashboard/subscriptions", subs: "/settings/subscriptions", barber: "/barbers" };
export const pathFor = (event: string, id: string) => { const to = EVENTS[event]?.to ?? "appointment"; return to === "barber" && id ? `/@${id}` : to === "appointment" || to === "today" ? `${PATH[to]}${id ? `?a=${id}` : ""}` : PATH[to]; };
const money = (c: number | null) => (c ? `$${(c / 100).toFixed(c % 100 ? 2 : 0)}` : "");

export function composeNotificationEmail(n: EmailNotice): Composed | null {
  const l: Lang = isLang(n.lang) ? n.lang : "en", t = (s: string, v?: Record<string, string>) => translate(l, s, v);
  const who = n.actor || t("Someone");
  if (n.kind === "request" || n.kind === "message") return { subject: t(n.kind === "request" ? "{who} wants to message you" : "New message from {who}", { who }), text: t("{who} sent you a message.", { who }), link: `${SITE}/messages${n.thread_id ? `/${n.thread_id}` : ""}` };
  if (n.kind === "review") return { subject: t("{who} left you a review", { who }), text: t("{who} gave you {n} out of 5 stars.", { who, n: (n.body ?? "").split("|")[0] || "5" }), link: `${SITE}/dashboard?tab=setup` };
  if (n.kind === "report") { const [reason, about] = (n.body ?? "").split("|"); return { subject: `New report: ${reason || "no reason given"}`, text: `Someone reported ${about || "a member"} (${reason || "no reason given"}). Read it and decide what to do in Admin.`, link: `${SITE}/admin` }; }
  if (n.kind === "feedback") { const [kind, said] = (n.body ?? "").split("|"); return { subject: `${kind === "idea" ? "New idea" : "Problem"} from ${who}`, text: said || "Read it in Admin.", link: `${SITE}/admin` }; }
  if (n.kind !== "booking") return null;
  const b = readBody(n.body), e = EVENTS[b.event];
  if (!e) return null;
  const v = { who, what: b.what || t("Your appointment"), when: b.when ? exactWhen(b.when, b.tz, l) : "", amount: money(n.amount_cents) };
  let text = t(e.text, v);
  if (b.event === "cancelled" && n.amount_cents) text += ` ${t("The {amount} deposit follows the cancellation rule. See the appointment.", v)}`;
  return { subject: t(e.title, v), text, link: SITE + pathFor(b.event, b.id) };
}

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
/** The email with a gift card in it. It goes to someone who may not have an account, in the buyer's language. The code is after the "#", which browsers never send to a server. */
export function giftEmail(g: { code: string; barber_name: string; buyer_name: string; to_name: string; message: string; amount_cents: number; lang: string }) {
  const l: Lang = isLang(g.lang) ? g.lang : "en", t = (s: string, v?: Record<string, string>) => translate(l, s, v), link = giftLink(g.code);
  const v = { who: g.buyer_name, barber: g.barber_name, amount: money(g.amount_cents), code: giftCode(g.code) };
  const text = t("{who} sent you a {amount} gift card for {barber}.", v), how = t("Your code is {code}. Use it when you book, or show it at the shop. It doesn't expire.", v);
  return { subject: text, text: [text, g.message, how, link].filter(Boolean).join("\n\n"), html: notificationHtml(g.to_name || null, [text, g.message, how].filter(Boolean).join("\n\n"), link, l, t("See your gift card"), t("You're getting this because {who} entered your email when buying it.", v)) };
}
/** Easier to read out loud: ABCD-EFGH-JKLM. */
export const giftCode = (code: string) => code.replace(/(.{4})(?=.)/g, "$1-");
export const giftLink = (code: string) => `${SITE}/gift-card#${code}`;

export function notificationHtml(name: string | null, text: string, link: string, l: Lang = "en", button?: string, why?: string) {
  const t = (s: string, v?: Record<string, string>) => translate(l, s, v);
  return `<!doctype html><html lang="${l}"><body style="margin:0;background:#fff;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;color:#161616">
<div style="max-width:480px;margin:0 auto;padding:32px 24px">
<p style="margin:0 0 24px"><img src="${SITE}/wordmark-black.png" alt="${NAME}" width="180" style="display:block;max-width:100%;height:auto;border:0" /></p>
<p style="font-size:16px;line-height:1.5;margin:0 0 8px">${esc(name ? t("Hi {name},", { name }) : t("Hi,"))}</p>
<p style="font-size:16px;line-height:1.5;margin:0 0 24px;white-space:pre-line">${esc(text)}</p>
<a href="${esc(link)}" style="display:inline-block;background:#161616;color:#fff;text-decoration:none;border-radius:999px;padding:12px 22px;font-size:16px">${esc(button ?? t("Open Haircutte"))}</a>
<p style="font-size:13px;line-height:1.5;color:#6b6b6b;margin:32px 0 0">${esc(why ?? t("You're getting this because of activity on your account. Turn off emails in Profile, Notifications."))}</p>
</div></body></html>`;
}
