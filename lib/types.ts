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

/** Anyone shown on the platform: a partner, a client, someone you message. */
export interface Person {
  id: string;
  name: string;
  username: string | null;
  avatarUrl: string | null;
  /** Listed partner (paid the application fee) */
  verified: boolean;
}

/** Profile links. linkedin and portfolio are legacy keys and are no longer shown. */
export interface SocialLinks { instagram?: string; strava?: string; website?: string; linkedin?: string; portfolio?: string }
/** Profile details a person fills in on Edit profile (all optional). */
export interface ProfileDetails {
  city: string | null;
  state: string | null;
  /** Fitness goals (stored in the career column). */
  career: string | null;
  interests: string[];
  languages: string[];
  links: SocialLinks;
}

export interface Me extends ProfileDetails {
  id: string;
  email: string;
  name: string;
  username: string | null;
  bio: string;
  avatarUrl: string | null;
  /** Listed partner (paid the application fee). */
  partner: boolean;
  allowRequests: boolean;
  /** Only people you've messaged or booked with see your details, links and gallery. */
  isPrivate: boolean;
  isAdmin: boolean;
  payouts: { connected: boolean; enabled: boolean } | null;
  /** Partner application: optional ID check, the application fee, and whether a draft was started or submitted. */
  application: { identity: "none" | "pending" | "verified" | "failed"; identityError: string | null; feePaid: boolean; started: boolean; submitted: boolean } | null;
  prefs: NotificationPrefs;
  unreadNotifications: number;
}

export interface NotificationPrefs { requests: boolean; follows: boolean; messages: boolean; email: boolean }

export interface AppNotification {
  id: string;
  kind: "request" | "message" | "follow" | "booking" | "review" | "report";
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

export interface PublicProfile extends Person, ProfileDetails {
  bio: string;
  joined: string;
  allowRequests: boolean;
  /** Private profile, and you can't see the private parts. */
  limited: boolean;
  followers: number;
  following: number;
  iFollow: boolean;
}
