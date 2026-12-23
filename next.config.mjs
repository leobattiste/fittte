import sentryConfig from "@sentry/nextjs/config";

const { withSentryConfig } = sentryConfig;

/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { remotePatterns: [{ protocol: "https", hostname: "**.supabase.co" }] },
  async headers() {
    return [{ source: "/:path*", headers: [
      { key: "X-Content-Type-Options", value: "nosniff" },
      { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
      // Nobody else may put fittte in a frame (clickjacking on Pay, Accept and Refund).
      { key: "X-Frame-Options", value: "SAMEORIGIN" },
      { key: "Content-Security-Policy", value: "frame-ancestors 'self'; base-uri 'self'; object-src 'none'" },
    ] }];
  },
  // Fundraising pages were removed when the platform became a fitness-partner marketplace.
  // /@username is served by the profile page in app/u/[username]
  async rewrites() {
    return [{ source: "/@:username", destination: "/u/:username" }];
  },
  async redirects() {
    return [
      { source: "/fundraise/:path*", destination: "/dashboard", permanent: false },
      { source: "/fundraise", destination: "/dashboard", permanent: false },
      // Services, payouts and profile editing moved out of Settings
      { source: "/profile/services/edit", destination: "/dashboard/companion", permanent: true },
      { source: "/dashboard/services/edit", destination: "/dashboard/companion", permanent: true },
      { source: "/service/:id*", destination: "/partners", permanent: false },
      { source: "/profile/services", destination: "/dashboard?tab=companion", permanent: true },
      { source: "/profile/payouts", destination: "/dashboard/payouts", permanent: true },
      { source: "/donations", destination: "/bookings", permanent: false },
      { source: "/saved", destination: "/partners", permanent: false },
      { source: "/discover", destination: "/partners", permanent: false },
      { source: "/explore", destination: "/partners", permanent: true },
      { source: "/students", destination: "/partners", permanent: true },
      { source: "/feed", destination: "/posts", permanent: true },
      { source: "/campaign/:id*", destination: "/partners", permanent: false },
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
