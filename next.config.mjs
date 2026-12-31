import sentryConfig from "@sentry/nextjs/config";

const { withSentryConfig } = sentryConfig;

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { remotePatterns: [{ protocol: "https", hostname: "**.supabase.co" }] },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Nobody else may put the site in a frame (clickjacking on Pay, Accept and Cancel).
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
    ] }];
  },
  // /@username is served by the profile page in app/u/[username]
  async rewrites() {
    // A barber's own website is at /username, for any address no page of ours answers (lib/profile-fields.ts keeps the names apart).
    return { beforeFiles: [], afterFiles: [{ source: "/.well-known/apple-app-site-association", destination: "/api/app/links" }, { source: "/@:username", destination: "/u/:username" }, { source: "/@:username/photos", destination: "/u/:username/photos" }], fallback: [{ source: "/:who([a-zA-Z0-9_]{3,20})", destination: "/site/:who" }] };
  },
  async redirects() {
    // Links people may still have from the first version.
    const gone = ["/partners", "/students", "/explore", "/discover", "/saved", "/categories", "/posts", "/feed", "/p/:id*", "/service/:id*"];
    return [
      ...gone.map((source) => ({ source, destination: "/barbers", permanent: false })),
      { source: "/bookings", destination: "/appointments", permanent: false },
      { source: "/become-a-barber", destination: "/apply", permanent: false },
      { source: "/dashboard/companion", destination: "/dashboard?tab=setup", permanent: false },
      { source: "/profile/payouts", destination: "/dashboard/payouts", permanent: false },
      { source: "/profile/settings", destination: "/profile", permanent: false },
      // Profiles live at /@username
      { source: "/u/:username", destination: "/@:username", permanent: true },
    ];
  },
};

export default withSentryConfig(nextConfig, {
  org: "pheelm",
  project: "fittte",
  silent: !process.env.CI,
  // Source maps upload only when SENTRY_AUTH_TOKEN is set.
  widenClientFileUpload: true,
});
