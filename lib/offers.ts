import { call, offerName, type Appointment, type Service, type Where } from "./barbers";
import { dateIn, fullDay, t } from "./i18n";
import type { ClientSub } from "./subs";

/*
 * Offers a barber makes, and gift cards for one barber, for the site and the iPhone app (expo/lib/offers.ts is the same file).
 * The database works out the real price; what's here only shows it before booking, with the same rules.
 */

/* ───────── Offers ───────── */
export interface Deal { id: string; name: string; kind: "percent" | "amount"; /** Percent, or cents. */ value: number; /** Empty means every service. */ serviceIds: string[]; startsOn: string; endsOn: string | null; firstVisit: boolean }
export interface MyOffer extends Deal { active: boolean; sentAt: string | null; sentTo: number; createdAt: string }
export interface MyOffers { /** Clients who said yes to offers. */ reach: number; nextSend: string | null; list: MyOffer[] }
export type OfferPatch = Partial<Pick<MyOffer, "id" | "name" | "kind" | "value" | "serviceIds" | "startsOn" | "endsOn" | "firstVisit" | "active">>;
export const myOffers = () => call<MyOffers>("my_offers");
export const saveOffer = (p: OfferPatch) => call<MyOffers>("save_offer", { p: Object.fromEntries(Object.entries(p).map(([k, v]) => [k.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`), v])) });
export const removeOffer = (id: string) => call<MyOffers>("remove_offer", { p_id: id });
export const sendOffer = (id: string) => call<MyOffers>("send_offer", { p_id: id });

/** "10% off" or "$5 off". */
export const offText = (d: Pick<Deal, "kind" | "value">, money: (c: number) => string) => t("{amount} off", { amount: d.kind === "percent" ? `${d.value}%` : money(d.value) });
/** Who and what it's for, in one line: "New clients · Adult haircut · Until Fri, Jan 9". */
export function dealLine(d: Deal, services: Pick<Service, "id" | "name">[], today: string): string {
  const names = services.filter((s) => d.serviceIds.includes(s.id)).map((s) => offerName(s.name));
  return [d.firstVisit ? t("New clients") : null, d.serviceIds.length ? names.join(", ") : t("All services"), d.startsOn > today ? t("From {day}", { day: fullDay(d.startsOn, undefined, true) }) : null, d.endsOn ? t("Until {day}", { day: fullDay(d.endsOn, undefined, true) }) : null].filter(Boolean).join(" · ");
}
/** The offers this person could get: one for new clients says nothing to someone who has been here. */
export const dealsFor = (b: { deals?: Deal[]; firstVisit?: boolean }) => (b.deals ?? []).filter((d) => !d.firstVisit || b.firstVisit !== false);
/** The offer that takes the most off these services on that day. Offers don't add up. */
export function bestDeal(deals: Deal[] | undefined, services: Service[], day: string, isNew: boolean): { id: string; name: string; off: number } | null {
  let best: { id: string; name: string; off: number } | null = null;
  for (const d of deals ?? []) {
    if (day < d.startsOn || (d.endsOn && day > d.endsOn) || (d.firstVisit && !isNew)) continue;
    const base = services.filter((s) => !d.serviceIds.length || d.serviceIds.includes(s.id)).reduce((n, s) => n + s.priceCents, 0);
    const off = Math.min(base, d.kind === "percent" ? Math.round((base * d.value) / 100) : d.value);
    if (off > 0 && off > (best?.off ?? 0)) best = { id: d.id, name: d.name, off };
  }
  return best;
}
export interface Quote { /** Before the subscription and the offer. */ list: number; /** What the subscription covers. */ cover: number; deal: { id: string; name: string; off: number } | null; price: number; gift: number; deposit: number; /** What's left to pay at the shop. */ rest: number }
/** What booking these would cost: what the subscription covers and then the offer come off first, then the gift card, and the gift card also covers the deposit. */
export function quote(o: { services: Service[]; deals?: Deal[]; day: string | null; isNew: boolean; gift?: Pick<GiftCard, "balanceCents"> | null; sub?: Pick<ClientSub, "serviceIds"> | null }): Quote {
  // Offers, gift cards and the deposit are only about what the subscription doesn't cover.
  const rest = o.services.filter((s) => !o.sub?.serviceIds.includes(s.id)), sum = (l: Service[], f: (s: Service) => number) => l.reduce((n, s) => n + f(s), 0), list = sum(o.services, (s) => s.priceCents), cover = list - sum(rest, (s) => s.priceCents);
  const deal = o.day ? bestDeal(o.deals, rest, o.day, o.isNew) : null, price = list - cover - (deal?.off ?? 0);
  const due = Math.min(price, sum(rest, (s) => s.depositCents)), gift = Math.min(o.gift?.balanceCents ?? 0, price), left = due - Math.min(gift, due), deposit = left < 50 ? 0 : left;
  return { list, cover, deal, price, gift, deposit, rest: price - gift - deposit };
}

/* ───────── Booking ───────── */
export interface Visit { barber: string; services: string[]; starts: string; note: string; photo: string | null; where?: Where | null; gift?: string | null; /** Their subscription, if it covers some of it. */ sub?: string | null; /** The price they were shown. */ price: number }
export const bookVisit = (v: Visit) => call<Appointment>("book_visit", { p: { barber: v.barber, services: v.services, starts: v.starts, note: v.note, photo: v.photo, price: v.price, ...(v.gift ? { gift: v.gift } : {}), ...(v.sub ? { sub: v.sub } : {}), ...(v.where ? { address: v.where.address, city: v.where.city, lat: v.where.lat, lng: v.where.lng } : {}) } });
/** The day of a moment on the barber's clock. */
export const dayOf = (at: string | null, timezone: string) => (at ? dateIn(at, timezone) : null);

/* ───────── Gift cards ───────── */
export interface GiftUse { id: string; cents: number; /** Used when booking, not typed in at the shop. */ visit: boolean; at: string; canUndo: boolean }
export interface GiftCard {
  id: string; side: "barber" | "holder" | "buyer"; /** Only for who bought it and who has it. */ code: string | null; last4: string; barberId: string | null; barberName: string; barberUsername: string | null; barberAvatar: string | null;
  buyerName: string; toName: string; toEmail?: string; message: string; amountCents: number; balanceCents: number; refundedCents: number; status: "active" | "refund_due" | "refunded"; /** Someone added it to their account. */ taken: boolean; mine: boolean; paidAt: string; uses: GiftUse[];
}
export interface SoldGifts { on: boolean; payouts: boolean; list: GiftCard[] }
export const GIFT_AMOUNTS = [2500, 5000, 7500, 10000] as const;
export const GIFT_MIN = 1000, GIFT_MAX = 50000;
export const myGifts = () => call<GiftCard[]>("my_gifts");
export const soldGifts = () => call<SoldGifts | null>("sold_gifts");
export const sellGifts = (on: boolean) => call<void>("sell_gifts", { p_on: on });
export const seeGift = (code: string) => call<GiftCard | null>("see_gift", { p_code: code });
export const claimGift = (code: string) => call<GiftCard>("claim_gift", { p_code: code });
export const redeemGift = (code: string, cents: number) => call<GiftCard>("redeem_gift", { p_code: code, p_cents: cents });
export const undoGiftUse = (id: string) => call<GiftCard>("undo_gift_use", { p_id: id });
/** Cards that can still pay for something at this barber. */
export const usable = (l: GiftCard[], barber: string) => l.filter((g) => g.mine && g.barberId === barber && g.status === "active" && g.balanceCents > 0);
export const giftState = (g: GiftCard, money: (c: number) => string) => g.status === "refund_due" ? t("Refund on its way") : g.status === "refunded" ? t("Refunded") : g.balanceCents === 0 ? t("Used up") : g.balanceCents < g.amountCents ? t("{left} left of {amount}", { left: money(g.balanceCents), amount: money(g.amountCents) }) : t("{amount} left", { amount: money(g.balanceCents) });
/** What happens to the gift card money if this visit is cancelled now. */
export function cancelGift(a: Pick<Appointment, "side" | "status" | "giftCents" | "giftStake">, free: boolean, money: (c: number) => string): string | null {
  if (!a.giftCents) return null;
  const kept = a.side === "client" && a.status === "confirmed" && !free ? a.giftStake ?? 0 : 0;
  if (a.side === "barber") return t("{amount} goes back on their gift card.", { amount: money(a.giftCents) });
  return kept ? t("The barber keeps {kept} of your gift card as the deposit.", { kept: money(kept) }) + (kept < a.giftCents ? ` ${t("{amount} goes back on it.", { amount: money(a.giftCents - kept) })}` : "") : t("{amount} goes back on your gift card.", { amount: money(a.giftCents) });
}
