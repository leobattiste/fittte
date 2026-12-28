/** Pages the iPhone app may open signed in, by name. Never a path from the request. */
export const APP_PAGES = { payouts: "/dashboard/payouts", fee: "/apply?step=9", plan: "/dashboard/plan", website: "/dashboard/website", studio: "/dashboard/studio", stripe_bank: "/dashboard/payouts/account_management", stripe_tax: "/dashboard/payouts/documents", stripe_notices: "/dashboard/payouts/notification_banner" } as const;
export type AppPage = keyof typeof APP_PAGES;
export const isAppPage = (v: unknown): v is AppPage => typeof v === "string" && Object.hasOwn(APP_PAGES, v);
