# Monitoring (Sentry)

Haircutte reports to the Sentry project `pheelm/fittte` (https://pheelm.sentry.io/projects/fittte/).

- **Errors**: browser, server and edge (`instrumentation-client.ts`, `sentry.server.config.ts`, `sentry.edge.config.ts`; shared settings in `lib/sentry-options.ts`). Server request errors are captured by `onRequestError` in `instrumentation.ts`. Stripe webhook failures are reported with the event type (Stripe retries them).
- **Tracing**: 20% of page loads, navigations and API requests.
- **Logs**: `Sentry.logger` calls plus console warnings and errors.
- **Session Replay**: only when an error happens, with all text masked and media blocked.
- **Crons**: the daily weekly-bookings job (`/api/cron/series`, 14:00 UTC) checks in as monitor `weekly-bookings`; Sentry alerts when a run fails or is missed.
- Reports go through `/sentry-tunnel` so ad blockers don't drop them. Only production sends; previews are tagged `preview`.
- No IP addresses, cookies or request bodies are sent (`sendDefaultPii: false`). Browser-extension noise is ignored.
- `NEXT_PUBLIC_SENTRY_DSN` is set in Vercel. Readable stack traces need `SENTRY_AUTH_TOKEN` (an organization auth token from Sentry › Settings › Auth Tokens) in Vercel; without it, builds skip uploading source maps.
