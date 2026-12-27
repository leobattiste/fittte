import { ACCENTS, offerName, whereText, type Accent, type BarberDetail, type Kit, type MyBarber } from "./barbers";
import { dollars } from "./format";
import { clockText, DAY_KEYS, dayShort, lengthText, t } from "./i18n";
import { qrSquares } from "./qr";

/*
 * Studio draws every design on a canvas, from the barber's own page: the picture on the screen is the file they download.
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
export function shopOf(b: MyBarber | BarberDetail, me: { name: string; username: string | null }, instagram: string, site: string): Shop {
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

/* ───────── Drawing ───────── */
const FONT = '-apple-system, "SF Pro Display", system-ui, "Segoe UI", Roboto, Helvetica, Arial, sans-serif';
interface Ink { bg: string; ink: string; soft: string; accent: string; on: string }
interface Say { size: number; weight?: number; color?: string; align?: CanvasTextAlign; /** Widest it may get. */ max: number; /** Most lines; it gets smaller until it fits. */ lines?: number; lead?: number; track?: number }
type C = CanvasRenderingContext2D;

const mix = (hex: string, to: number, by: number) => `#${[1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - by) + to * by).toString(16).padStart(2, "0")).join("")}`;
function inkOf(look: Look, accent: Accent): Ink {
  const a = ACCENTS[accent];
  return look === "light" ? { bg: "#FFFFFF", ink: "#191919", soft: "#656565", accent: a ?? "#191919", on: "#FFFFFF" } : { bg: "#191919", ink: "#FFFFFF", soft: "#C4C4C4", accent: a ? mix(a, 255, 0.38) : "#FFFFFF", on: "#191919" };
}
const font = (c: C, size: number, weight: number, track = 0) => { c.font = `${weight} ${size}px ${FONT}`; try { c.letterSpacing = `${(track * size).toFixed(2)}px`; } catch { /* older browsers */ } };
function split(c: C, text: string, max: number) {
  const out: string[] = [];
  for (const part of text.split("\n")) {
    let line = "";
    for (const w of part.split(/\s+/).filter(Boolean)) { const next = line ? `${line} ${w}` : w; if (line && c.measureText(next).width > max) { out.push(line); line = w; } else line = next; }
    out.push(line);
  }
  return out;
}
/** Writes from `y`, the top of the first line, and returns where the next thing can start. Too long: smaller, never cut. */
function write(c: C, text: string, x: number, y: number, o: Say): number {
  if (!text.trim()) return y;
  const weight = o.weight ?? 400, most = o.lines ?? 1, track = o.track ?? (o.size > 60 ? -0.02 : 0);
  let size = o.size, lines: string[];
  for (;;) { font(c, size, weight, track); lines = split(c, text, o.max); if ((lines.length <= most && lines.every((l) => c.measureText(l).width <= o.max)) || size < o.size * 0.35) break; size *= 0.95; }
  c.fillStyle = o.color ?? "#191919"; c.textAlign = o.align ?? "left"; c.textBaseline = "alphabetic";
  const step = size * (o.lead ?? 1.16);
  lines.forEach((l, i) => c.fillText(l, x, y + size * 0.86 + i * step));
  return y + lines.length * step;
}
/** How tall `write` would be. */
const tall = (c: C, text: string, o: Say) => { c.save(); c.globalAlpha = 0; const h = write(c, text, 0, 0, o); c.restore(); return h; };
const box = (c: C, x: number, y: number, w: number, h: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.roundRect(x, y, w, h, r); c.fill(); };
/** A photo filling a space, cut evenly; faces are usually above the middle. */
function photoIn(c: C, img: HTMLImageElement, x: number, y: number, w: number, h: number, r = 0) {
  const k = Math.max(w / img.naturalWidth, h / img.naturalHeight), sw = w / k, sh = h / k;
  c.save(); c.beginPath(); c.roundRect(x, y, w, h, r); c.clip(); c.drawImage(img, (img.naturalWidth - sw) / 2, (img.naturalHeight - sh) * 0.35, sw, sh, x, y, w, h); c.restore();
}
/** Dark squares on a white card, with the empty edge every camera needs. */
function code(c: C, text: string, x: number, y: number, size: number, r = size * 0.07) {
  const q = qrSquares(text), pad = Math.round(size * 0.09), cell = Math.floor((size - pad * 2) / q.length), at = Math.round((size - cell * q.length) / 2);
  box(c, x, y, size, size, r, "#FFFFFF"); c.fillStyle = "#191919";
  q.forEach((row, j) => row.forEach((on, i) => { if (on) c.fillRect(Math.round(x) + at + i * cell, Math.round(y) + at + j * cell, cell, cell); }));
}
function ground(c: C, w: number, h: number, look: Look, k: Ink, img: HTMLImageElement | null, from = 0.35) {
  c.fillStyle = k.bg; c.fillRect(0, 0, w, h);
  if (look !== "photo" || !img) return;
  photoIn(c, img, 0, 0, w, h);
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, "rgba(0,0,0,.42)"); g.addColorStop(from, "rgba(0,0,0,.34)"); g.addColorStop(1, "rgba(0,0,0,.86)");
  c.fillStyle = g; c.fillRect(0, 0, w, h);
}

export interface Design { tool: Tool; shop: Shop; kit: Kit; look: Look; accent: Accent; photo: HTMLImageElement | null }
export function draw(c: C, side: Side, d: Design) {
  const { w: W, h: H } = side, { shop: s, look, photo } = d, k = inkOf(look, d.accent), word = (key: string) => { const f = d.tool.fields.find((x) => x.key === key); return f ? wordOf(f, d.kit, s) : ""; };
  c.save(); c.clearRect(0, 0, W, H);
  const contact = [word("phone"), s.instagram && `@${s.instagram}`, s.where].filter(Boolean) as string[];
  switch (d.tool.kind) {
    case "card": {
      if (side.key === "back") {
        ground(c, W, H, look === "photo" ? "dark" : look, k, null);
        code(c, s.url, 70, 110, 380); if (look === "light") { c.strokeStyle = "#E2E2E2"; c.lineWidth = 2; c.beginPath(); c.roundRect(70, 110, 380, 380, 27); c.stroke(); }
        let y = 128; y = write(c, t("Scan to book"), 510, y, { size: 52, weight: 700, color: k.accent, max: 470 }) + 8;
        y = write(c, s.link, 510, y, { size: 32, weight: 600, color: k.ink, max: 470 }) + 34;
        for (const l of contact) y = write(c, l, 510, y, { size: 30, color: k.soft, max: 470, lines: 2 }) + 12;
        break;
      }
      const has = look === "photo" && photo; c.fillStyle = k.bg; c.fillRect(0, 0, W, H);
      if (has) photoIn(c, photo, 620, 0, 430, H);
      const max = has ? 480 : 890, name = { size: 104, weight: 700, color: k.ink, max, lines: 2, lead: 1.02 }, h = tall(c, s.name, name);
      box(c, 80, 80, 92, 12, 6, k.accent);
      const y = write(c, s.name, 76, H - 92 - h - 46, name); write(c, word("tag"), 80, y + 12, { size: 36, color: k.soft, max });
      break;
    }
    case "menu": {
      ground(c, W, H, look, k, photo, 0.2);
      if (look === "photo") { c.fillStyle = "rgba(0,0,0,.45)"; c.fillRect(0, 0, W, H); }
      let y = write(c, s.name, 200, 220, { size: 84, weight: 600, color: k.soft, max: 2150 });
      y = write(c, word("menu_title"), 190, y + 10, { size: 270, weight: 700, color: k.ink, max: 2160 }) + 30; box(c, 200, y, 220, 24, 12, k.accent); y += 130;
      const foot = 640, room = H - foot - y, list = s.services.slice(0, 22), step = Math.min(210, room / Math.max(1, list.length)), size = Math.min(92, step * 0.5);
      for (const x of list) {
        font(c, size, 700); const pw = c.measureText(x.price).width;
        write(c, x.price, W - 200, y, { size, weight: 700, color: k.ink, max: 600, align: "right" }); write(c, x.name, 200, y, { size, weight: 600, color: k.ink, max: 2090 - pw });
        if (step > 130) write(c, x.time, 200, y + size * 1.14, { size: size * 0.56, color: k.soft, max: 1500 });
        y += step; if (x !== list[list.length - 1]) { c.fillStyle = look === "light" ? "#E2E2E2" : "rgba(255,255,255,.18)"; c.fillRect(200, y - step * 0.17, W - 400, 3); }
      }
      code(c, s.url, W - 200 - 420, H - 620, 420); const fy = write(c, word("menu_note"), 200, H - 560, { size: 92, weight: 700, color: k.accent, max: 1580, lines: 2 });
      write(c, s.link, 200, fy + 16, { size: 58, weight: 600, color: k.ink, max: 1580 }); if (s.where) write(c, s.where, 200, fy + 96, { size: 50, color: k.soft, max: 1580, lines: 2 });
      break;
    }
    case "flyer": {
      const over = look === "photo" && photo; ground(c, W, H, look, k, photo);
      if (!over && photo) photoIn(c, photo, 90, 90, W - 180, 860, 60);
      const title = { size: 190, weight: 700, color: k.ink, max: W - 180, lines: 3, lead: 1.02 }, text = { size: 62, color: k.soft, max: W - 180, lines: 5, lead: 1.35 };
      const top = over ? H - 480 - tall(c, word("flyer_title"), title) - tall(c, word("flyer_text"), text) - 60 : 1030;
      let y = write(c, word("flyer_title"), 84, top, title) + 30; y = write(c, word("flyer_text"), 90, y, text);
      code(c, s.url, W - 90 - 310, H - 90 - 310, 310);
      box(c, 90, H - 400, 110, 16, 8, k.accent); y = write(c, s.name, 90, H - 350, { size: 78, weight: 700, color: k.ink, max: 940 });
      y = write(c, s.link, 90, y + 8, { size: 46, weight: 600, color: k.accent, max: 940 }); y = write(c, s.where, 90, y + 8, { size: 42, color: k.soft, max: 940 }); write(c, word("flyer_end"), 90, y + 8, { size: 34, color: k.soft, max: 940 });
      break;
    }
    case "social": {
      const over = look === "photo" && photo, story = side.key === "story", low = story ? 300 : 90; ground(c, W, H, look, k, photo);
      const title = { size: side.key === "square" && !over ? 104 : 136, weight: 700, color: k.ink, max: W - 150, lines: 3, lead: 1.02 }, text = { size: 48, color: k.soft, max: W - 150, lines: 3, lead: 1.32 };
      const top = H - low - 130 - tall(c, word("social_title"), title) - tall(c, word("social_text"), text) - 24, from = story ? 260 : 60;
      // The photo ends above the words, however many lines they take.
      if (!over && photo) photoIn(c, photo, 60, from, W - 120, Math.max(120, top - from - 48), 56);
      const y = write(c, word("social_title"), 72, top, title) + 24; write(c, word("social_text"), 75, y, text);
      const pill = s.link; font(c, 38, 600); const pw = Math.min(c.measureText(pill).width + 68, W - 150); box(c, 75, H - low - 76, pw, 80, 40, k.accent); write(c, pill, 75 + pw / 2, H - low - 58, { size: 38, weight: 600, color: k.on, align: "center", max: pw - 60 });
      break;
    }
    case "appointment": {
      const flat = look === "photo" ? "dark" : look; ground(c, W, H, flat, k, null);
      write(c, word("appt_title"), 68, 66, { size: 56, weight: 700, color: k.ink, max: 640 }); box(c, 70, 146, 84, 10, 5, k.accent);
      [t("Date"), t("Time"), t("With")].forEach((l, i) => { const y = 214 + i * 84; write(c, l, 70, y, { size: 30, weight: 600, color: k.soft, max: 150 }); c.fillStyle = k.soft; c.fillRect(200, y + 34, 470, 2.5); if (i === 2) write(c, s.name, 204, y - 8, { size: 34, weight: 600, color: k.ink, max: 460 }); });
      write(c, [word("phone"), s.where].filter(Boolean).join(" · "), 70, 484, { size: 28, color: k.soft, max: 640, lines: 2 });
      code(c, s.url, 730, 120, 260); if (flat === "light") { c.strokeStyle = "#E2E2E2"; c.lineWidth = 2; c.beginPath(); c.roundRect(730, 120, 260, 260, 18); c.stroke(); }
      write(c, t("Scan to move or cancel"), 860, 398, { size: 26, weight: 600, color: k.ink, align: "center", max: 280, lines: 2 });
      break;
    }
    case "qr": {
      if (side.key === "plain") { code(c, s.url, 0, 0, W, 0); break; }
      ground(c, W, H, look === "photo" ? "dark" : look, k, null); code(c, s.url, 130, 130, 940);
      const y = write(c, word("qr_title"), W / 2, 1130, { size: 124, weight: 700, color: k.accent, align: "center", max: 1000 }); write(c, s.link, W / 2, y + 8, { size: 50, weight: 600, color: k.ink, align: "center", max: 1000 }); break;
    }
    case "contact": {
      ground(c, W, H, look, k, photo, 0.2);
      const card = vcard(s, { ...d.kit, tag: word("tag"), phone: word("phone") }); let y = 84;
      if (look !== "photo" && photo) { photoIn(c, photo, W / 2 - 120, 84, 240, 240, 120); y = 356; }
      y = write(c, s.name, W / 2, y, { size: 92, weight: 700, color: k.ink, align: "center", max: 940, lines: 2, lead: 1.04 }); y = write(c, word("tag"), W / 2, y + 8, { size: 42, color: k.soft, align: "center", max: 940 });
      const size = Math.min(600, H - 210 - y - 50); code(c, card, (W - size) / 2, y + 40, size);
      if (look === "light") { c.strokeStyle = "#E2E2E2"; c.lineWidth = 2; c.beginPath(); c.roundRect((W - size) / 2, y + 40, size, size, size * 0.07); c.stroke(); }
      y = write(c, t("Scan to save my contact"), W / 2, H - 158, { size: 48, weight: 700, color: k.accent, align: "center", max: 940 }); write(c, [word("phone"), s.instagram && `@${s.instagram}`].filter(Boolean).join(" · ") || s.link, W / 2, y + 4, { size: 36, color: k.soft, align: "center", max: 940 });
      break;
    }
    case "sign": {
      ground(c, W, H, look, k, photo, 0.5);
      if (side.key === "hours") {
        if (look === "photo") { c.fillStyle = "rgba(0,0,0,.4)"; c.fillRect(0, 0, W, H); }
        let y = write(c, s.shop || s.name, 180, 220, { size: 100, weight: 600, color: k.soft, max: 1840 }); y = write(c, t("Opening hours"), 168, y + 10, { size: 270, weight: 700, color: k.ink, max: 1860, lines: 2, lead: 1.02 }) + 50; box(c, 180, y, 220, 24, 12, k.accent); y += 160;
        const step = Math.min(230, (H - 860 - y) / s.hours.length);
        for (const [day, time] of s.hours) { const size = Math.min(100, step * 0.55); write(c, day, 180, y, { size, weight: 700, color: k.ink, max: 800 }); write(c, time, W - 180, y, { size, color: k.soft, align: "right", max: 1050 }); y += step; }
        code(c, s.url, 180, H - 700, 520); const z = write(c, t("Scan to book"), 780, H - 600, { size: 140, weight: 700, color: k.accent, max: 1240 }); write(c, s.link, 780, z + 14, { size: 72, weight: 600, color: k.ink, max: 1240 });
        break;
      }
      let y = write(c, word("sign_title"), W / 2, 260, { size: 300, weight: 700, color: k.ink, align: "center", max: 1840, lines: 3, lead: 1.02 }) + 50; y = write(c, word("sign_text"), W / 2, y, { size: 92, color: k.soft, align: "center", max: 1700, lines: 3, lead: 1.35 }) + 110;
      const size = Math.min(1360, H - 560 - y); code(c, s.url, (W - size) / 2, y, size); if (look === "light") { c.strokeStyle = "#E2E2E2"; c.lineWidth = 4; c.beginPath(); c.roundRect((W - size) / 2, y, size, size, size * 0.07); c.stroke(); }
      y = write(c, s.name, W / 2, H - 390, { size: 130, weight: 700, color: k.ink, align: "center", max: 1840 }); write(c, s.link, W / 2, y + 12, { size: 82, weight: 600, color: k.accent, align: "center", max: 1840 });
    }
  }
  c.restore();
}

/** One side as a finished picture. */
export function picture(side: Side, d: Design): HTMLCanvasElement {
  const el = document.createElement("canvas"); el.width = side.w; el.height = side.h;
  draw(el.getContext("2d")!, side, d); return el;
}
/** Ten cards on a letter page, with marks to cut along. */
export function tenUp(card: HTMLCanvasElement): HTMLCanvasElement {
  const el = document.createElement("canvas"); el.width = 2550; el.height = 3300;
  const c = el.getContext("2d")!; c.fillStyle = "#FFFFFF"; c.fillRect(0, 0, 2550, 3300);
  const x0 = 225, y0 = 150; c.fillStyle = "#9A9A9A";
  for (let i = 0; i <= 2; i++) for (const y of [y0 - 80, y0 + 3000 + 20]) c.fillRect(x0 + i * 1050 - 1, y, 2, 60);
  for (let j = 0; j <= 5; j++) for (const x of [x0 - 80, x0 + 2100 + 20]) c.fillRect(x, y0 + j * 600 - 1, 60, 2);
  for (let j = 0; j < 5; j++) for (let i = 0; i < 2; i++) c.drawImage(card, x0 + i * 1050, y0 + j * 600);
  return el;
}
export const fileOf = (el: HTMLCanvasElement, type: "image/png" | "image/jpeg") => new Promise<Blob>((ok, no) => el.toBlob((b) => (b ? ok(b) : no(new Error(t("We couldn't make the file. Try again.")))), type, 0.94));

/** A PDF with one picture a page, at its real size on paper. */
export async function pdfOf(pages: { el: HTMLCanvasElement; dpi: number }[]): Promise<Blob> {
  const enc = new TextEncoder(), parts: Uint8Array[] = [], at: number[] = []; let size = 0;
  const put = (x: string | Uint8Array) => { const b = typeof x === "string" ? enc.encode(x) : x; parts.push(b); size += b.length; };
  const obj = (n: number, body: string, data?: Uint8Array) => { at[n] = size; put(`${n} 0 obj\n${body}\n`); if (data) { put("stream\n"); put(data); put("\nendstream\n"); } put("endobj\n"); };
  put("%PDF-1.4\n"); obj(1, "<< /Type /Catalog /Pages 2 0 R >>"); obj(2, `<< /Type /Pages /Count ${pages.length} /Kids [${pages.map((_, i) => `${3 + i * 3} 0 R`).join(" ")}] >>`);
  for (const [i, { el, dpi }] of pages.entries()) {
    const n = 3 + i * 3, w = ((el.width / dpi) * 72).toFixed(2), h = ((el.height / dpi) * 72).toFixed(2), jpg = new Uint8Array(await (await fileOf(el, "image/jpeg")).arrayBuffer()), show = enc.encode(`q ${w} 0 0 ${h} 0 0 cm /P Do Q`);
    obj(n, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /P ${n + 2} 0 R >> >> /Contents ${n + 1} 0 R >>`); obj(n + 1, `<< /Length ${show.length} >>`, show);
    obj(n + 2, `<< /Type /XObject /Subtype /Image /Width ${el.width} /Height ${el.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>`, jpg);
  }
  const start = size, count = at.length;
  put(`xref\n0 ${count}\n0000000000 65535 f \n${at.slice(1).map((o) => `${String(o).padStart(10, "0")} 00000 n \n`).join("")}trailer\n<< /Size ${count} /Root 1 0 R >>\nstartxref\n${start}\n%%EOF`);
  return new Blob(parts as BlobPart[], { type: "application/pdf" });
}
