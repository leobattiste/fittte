import { fullDay, lang, dateIn, t, timeOf } from "./i18n";

const HERE = () => Intl.DateTimeFormat().resolvedOptions().timeZone || "America/New_York";
/** Times on messages and notifications, on this device's clock. */
export const relTime = (iso: string) => {
  const tz = HERE(), day = dateIn(iso, tz), days = Math.round((Date.parse(dateIn(new Date(), tz)) - Date.parse(day)) / 864e5);
  if (days <= 0) return timeOf(iso, tz);
  if (days === 1) return t("Yesterday");
  const full = fullDay(day, lang(), true);
  return days < 7 ? full.split(/[ ,]/)[0] : full;
};
export const shortDate = (iso: string) => fullDay(dateIn(iso, HERE()), lang(), true);

/** Client-side hint shown while typing. The server also flags these messages on send. */
export function screenMessage(text: string): null | string {
  const low = text.toLowerCase();
  if (/\b(\+?1[\s.-]?)?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4}\b/.test(low) || /(cash ?app|venmo|zelle|paypal|apple ?pay|whatsapp|telegram)/.test(low))
    return t("Book here so your time and deposit are protected. Money sent another way before the appointment isn't.");
  if (/(hook ?up|sexy|nudes|sugar|date me|send (me )?(pics|photos))/.test(low))
    return t("Keep messages respectful. Romantic or sexual messages break our rules.");
  return null;
}

export const dollars = (cents: number) => {
  const d = cents / 100;
  return `$${d.toLocaleString("en-US", { minimumFractionDigits: d % 1 ? 2 : 0, maximumFractionDigits: 2 })}`;
};
