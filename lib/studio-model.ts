import { offerName, whereText, type BarberDetail, type Kit, type MyBarber } from "./barbers";
import { clockText, DAY_KEYS, dayShort, lengthText, t } from "./i18n";

/*
 * Studio templates use the same fields, dimensions and shop data on iOS and the website.
 * Print sizes are drawn at 300 dots an inch (signs at 200, the most a phone's canvas can hold).
 */
export type Kind = "card" | "menu" | "flyer" | "social" | "appointment" | "qr" | "contact" | "sign";
export type Look = "light" | "dark" | "photo";
export interface Side { key: string; label: string; w: number; h: number }
interface Field { key: string; label: string; max: number; area?: boolean; start: (s: Shop) => string }
export interface Tool { kind: Kind; title: string; about: string; /** Dots an inch, when it's made to print. */ dpi?: number; sides: Side[]; fields: Field[]; /** Uses one of their photos. */ photo?: boolean; /** Also as a letter page with ten to cut out. */ sheet?: boolean }

export interface Shop { name: string; shop: string; where: string; link: string; url: string; instagram: string; years: number | null; mobile: boolean; services: { name: string; price: string; time: string }[]; hours: [string, string][]; photos: string[]; street: string; city: string; state: string }

export const LOOKS: [Look, string][] = [["light", "Light"], ["dark", "Dark"], ["photo", "Photo"]];
const tag: Field = { key: "tag", label: "Line under your name", max: 60, start: (s) => s.shop || t("Barber") };
const phone: Field = { key: "phone", label: "Phone to print (optional)", max: 24, start: () => "" };
const say = (key: string, label: string, max: number, text: string, area = false): Field => ({ key, label, max, area, start: () => t(text) });
const POST: Side[] = [{ key: "post", label: "Post", w: 1080, h: 1350 }, { key: "square", label: "Square", w: 1080, h: 1080 }, { key: "story", label: "Story", w: 1080, h: 1920 }];
export const TOOLS: Tool[] = [
  { kind: "card", title: "Business cards", about: "Front and back, 3.5 × 2 inches", dpi: 300, photo: true, sheet: true, sides: [{ key: "front", label: "Front", w: 1050, h: 600 }, { key: "back", label: "Back", w: 1050, h: 600 }], fields: [tag, phone] },
  { kind: "menu", title: "Service menus", about: "Your services and prices, letter size", dpi: 300, photo: true, sides: [{ key: "page", label: "Page", w: 2550, h: 3300 }], fields: [say("menu_title", "Title", 40, "Services"), say("menu_note", "Note at the bottom", 90, "Book online in a minute")] },
  { kind: "flyer", title: "Promotional flyers", about: "An offer or some news, 5 × 7 inches", dpi: 300, photo: true, sides: [{ key: "page", label: "Page", w: 1500, h: 2100 }], fields: [say("flyer_title", "Headline", 40, "Fresh cut, easy booking"), say("flyer_text", "Details", 140, "New clients welcome. Pick your time online and skip the wait.", true), say("flyer_end", "Small print (optional)", 60, "")] },
  { kind: "social", title: "Social media graphics", about: "Post, square and story", photo: true, sides: POST, fields: [say("social_title", "Headline", 40, "Chairs are open this week"), say("social_text", "Details", 90, "Book your spot. Link in bio.", true)] },
  { kind: "appointment", title: "Appointment cards", about: "To hand out, with lines to fill in", dpi: 300, sheet: true, sides: [{ key: "front", label: "Card", w: 1050, h: 600 }], fields: [say("appt_title", "Title", 30, "Your next appointment"), phone] },
  { kind: "qr", title: "QR codes", about: "Opens your page when scanned", sides: [{ key: "words", label: "With words", w: 1200, h: 1500 }, { key: "plain", label: "Code only", w: 1200, h: 1200 }], fields: [say("qr_title", "Words", 30, "Scan to book")] },
  { kind: "contact", title: "Digital contact cards", about: "Clients save you to their phone", photo: true, sides: [{ key: "page", label: "Card", w: 1080, h: 1350 }], fields: [tag, phone] },
  { kind: "sign", title: "Shop signs", about: "For your door or mirror, 11 × 17 inches", dpi: 200, photo: true, sides: [{ key: "book", label: "Scan to book", w: 2200, h: 3400 }, { key: "hours", label: "Opening hours", w: 2200, h: 3400 }], fields: [say("sign_title", "Headline", 30, "Scan to book your cut"), say("sign_text", "Under it", 80, "Pick a time on your phone. No calls, no waiting.", true)] },
];
export const toolOf = (kind: string) => TOOLS.find((x) => x.kind === kind);

const short = (url: string) => url.replace(/^https:\/\/(www\.)?/, "");
/** A barber's page as Studio needs it. Hours that repeat are one line: "Mon – Fri". */
export function shopOf(b: MyBarber | BarberDetail, me: { name: string; username: string | null }, instagram: string, site: string, dollars: (cents: number) => string): Shop {
  const days = [...DAY_KEYS.slice(1), DAY_KEYS[0]], said = (d: (typeof DAY_KEYS)[number]) => { const h = b.hours[d]; return h ? `${clockText(h.from)} – ${clockText(h.to)}` : t("Closed"); };
  const hours: [string, string][] = [];
  for (let i = 0; i < 7;) { let j = i; while (j < 6 && said(days[j + 1]) === said(days[i])) j++; hours.push([i === j ? dayShort(days[i]) : `${dayShort(days[i])} – ${dayShort(days[j])}`, said(days[i])]); i = j + 1; }
  const url = `${site}/@${me.username ?? ""}`;
  return { name: me.name, shop: b.shopName ?? "", where: b.place === "shop" ? [b.address, b.city].filter(Boolean).join(", ") : whereText(b), link: short(url), url, instagram, years: b.years, mobile: b.place === "mobile",
    services: b.services.filter((s) => !("active" in s) || s.active !== false).map((s) => ({ name: offerName(s.name), price: dollars(s.priceCents), time: lengthText(s.minutes) })), hours, photos: b.photos.map((p) => p.url),
    street: b.place === "shop" ? b.address ?? "" : "", city: b.city ?? "", state: b.state ?? "" };
}

/** What goes on the design: their words, or ours to start from. An emptied box stays empty. */
export const wordOf = (f: Field, kit: Kit, s: Shop) => kit[f.key] ?? f.start(s);
const esc = (s: string) => s.replace(/[\\;,]/g, (c) => `\\${c}`).replace(/\n/g, "\\n");
/** A contact a phone can save, from a file or a QR code. */
export function vcard(s: Shop, kit: Kit) {
  const [last, ...first] = s.name.trim().split(/\s+/).reverse(), about = kit.tag ?? "";
  return ["BEGIN:VCARD", "VERSION:3.0", `N:${esc(first.length ? last : "")};${esc(first.reverse().join(" ") || last)};;;`, `FN:${esc(s.name)}`, s.shop && `ORG:${esc(s.shop)}`, `TITLE:${esc(about && about !== s.shop ? about : t("Barber"))}`,
    kit.phone && `TEL;TYPE=CELL:${kit.phone.replace(/[^\d+]/g, "")}`, `URL:${s.url}`, (s.street || s.city) && `ADR;TYPE=WORK:;;${esc(s.street)};${esc(s.city)};${esc(s.state)};;`, "END:VCARD"].filter(Boolean).join("\r\n");
}
