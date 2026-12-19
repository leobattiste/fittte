import * as Sentry from "@sentry/nextjs";
import { sentryBase } from "@/lib/sentry-options";

Sentry.init({
  ...sentryBase,
  // Reports go through fittte's own /sentry-tunnel so ad blockers don't drop them.
  tunnel: "/sentry-tunnel",
  denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//, /^safari-(web-)?extension:\/\//],
  // Replays only when an error happens; text and media are masked so member details stay private.
  replaysSessionSampleRate: 0,
  replaysOnErrorSampleRate: 1.0,
  integrations: [
    Sentry.replayIntegration({ maskAllText: true, blockAllMedia: true }),
    Sentry.consoleLoggingIntegration({ levels: ["warn", "error"] }),
  ],
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
