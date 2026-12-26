import type { Me } from "./types";
import { t } from "./i18n";

/** Public page: /@username. A barber's booking link is the same address. */
export const profileHref = (p: { username?: string | null; id: string }) => `/@${p.username || p.id}`;
export const bookHref = (p: { username?: string | null; id: string }, more = "") => `/book/${p.username || p.id}${more}`;

/** A barber with a page works from the Dashboard; everyone else sees where their application stands. */
export const isBarber = (me: Pick<Me, "barber">) => me.barber === "live" || me.barber === "paused";
export const barberCta = (me: Pick<Me, "barber">) => isBarber(me) ? t("Dashboard") : !me.barber || me.barber === "removed" ? t("Become a barber") : me.barber === "approved" ? t("Go live") : t("Your application");
export const barberHref = (me: Pick<Me, "barber">) => (isBarber(me) ? "/dashboard" : "/apply");
