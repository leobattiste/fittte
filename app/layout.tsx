import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider, Words } from "@/lib/store";
import { NAME, SITE } from "@/lib/site";
import { Shell } from "@/components/shell";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: NAME, template: `%s | ${NAME}` },
  description: "Find and book Haitian barbers.",
  openGraph: { siteName: NAME, type: "website", images: ["/og.png"] },
  appleWebApp: { capable: true, statusBarStyle: "default", title: "HB" },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [{ media: "(prefers-color-scheme: dark)", color: "#191919" }, { media: "(prefers-color-scheme: light)", color: "#F4F4F4" }],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head><link rel="preload" href="/fonts/vampiro-one.woff2" as="font" type="font/woff2" crossOrigin="" /></head>
      <body>
        <AppProvider>
          <Words><Shell>{children}</Shell></Words>
        </AppProvider>
      </body>
    </html>
  );
}
