/** Shared Sentry settings for the browser, server and edge runtimes. */
export const sentryBase = {
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: process.env.NODE_ENV === "production" && Boolean(process.env.NEXT_PUBLIC_SENTRY_DSN),
  environment: process.env.NEXT_PUBLIC_VERCEL_ENV ?? process.env.VERCEL_ENV ?? "development",
  release: process.env.NEXT_PUBLIC_VERCEL_GIT_COMMIT_SHA ?? process.env.VERCEL_GIT_COMMIT_SHA,
  // Tracing: a sample of page loads, navigations and API requests.
  tracesSampleRate: 0.2,
  // Logs: Sentry.logger calls plus console warnings and errors.
  enableLogs: true,
  // No IP addresses, cookies or request bodies.
  sendDefaultPii: false,
  // Noise from browser extensions, not fittte.
  ignoreErrors: [
    "Invalid call to runtime.sendMessage(). Tab not found.",
    /^Object Not Found Matching Id/,
    "ResizeObserver loop completed with undelivered notifications.",
  ],
};
