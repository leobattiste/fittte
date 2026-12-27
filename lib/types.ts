import type { BarberLinks, BarberStatus } from "./barbers";
import type { Lang } from "./i18n";

/** Stripe's connected-account balance. */
export interface PayoutSummary {
  platformManaged?: boolean;
  configured: boolean;
  connected: boolean;
  livemode: boolean;
  chargesEnabled: boolean;
  payoutsEnabled: boolean;
  requirementsDue: boolean;
  status: "not_connected" | "restricted" | "pending" | "ready";
  currency: "usd";
  balance: { availableCents: number; pendingCents: number };
  payoutSchedule: { interval: string };
  payouts: { id: string; amountCents: number; currency: string; status: string; arrivalDate: number; createdAt: number }[];
  bank?: { bankName: string; last4: string };
}

/** Anyone shown here: a barber, a client, someone you message. */
export interface Person { id: string; name: string; username: string | null; avatarUrl: string | null }
export type SocialLinks = BarberLinks;

export interface Me extends Person {
  email: string; bio: string; city: string | null; state: string | null; languages: string[]; links: SocialLinks;
  /** Null until they start a barber application. */
  barber: BarberStatus | null;
  /** Their Stripe account can take deposits. */
  payouts: boolean;
  /** Messages from new people wait in Requests. */ newToRequests: boolean; /** Only people they booked or talked with can open their profile. */ isPrivate: boolean; phone: string; isAdmin: boolean; lang: Lang; prefs: NotificationPrefs; unreadNotifications: number;
}
/** Missing means on, except `offers`, which nobody gets without asking. */
export interface NotificationPrefs { requests: boolean; messages: boolean; email: boolean; push?: boolean; reminders?: boolean; bookings?: boolean; reviews?: boolean; offers?: boolean }

export interface AppNotification {
  id: string;
  kind: "request" | "message" | "booking" | "review" | "report" | "feedback";
  createdAt: string;
  read: boolean;
  amountCents: number | null;
  body: string | null;
  threadId: string | null;
  actor: Person | null;
}

export interface Reaction { userId: string; emoji: string }

export interface Message {
  id: string;
  fromMe: boolean;
  text: string;
  at: string;
  flagged: boolean;
  /** When the other person read it (only meaningful for messages I sent). */
  readAt?: string | null;
  reactions?: Reaction[];
}

export interface Thread {
  id: string;
  peer: Person;
  status: "request" | "accepted" | "declined";
  requestedByMe: boolean;
  unread: number;
  lastAt?: string;
  lastText?: string;
  lastFromMe?: boolean;
  messages: Message[];
  loaded: boolean;
}

export interface PublicProfile extends Person { bio: string; city: string | null; state: string | null; languages: string[] }
