/** Public profile URL: /@username. */
export const profileHref = (p: { username?: string | null; id: string }) => `/@${p.username || p.id}`;

/** Label for the partner entry point: approved partners get their Dashboard; a saved draft says Continue. */
export const partnerCta = (me: { partner: boolean; application: { started: boolean } | null }) =>
  me.partner ? "Dashboard" : me.application?.started ? "Continue partner application" : "Become a partner";
