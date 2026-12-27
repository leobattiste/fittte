import type { Metadata, Viewport } from "next";
import "./globals.css";
import { AppProvider, Words } from "@/lib/store";
import { NAME, SITE } from "@/lib/site";
import { Shell } from "@/components/shell";
import { THEME_SCRIPT } from "@/lib/theme-script";

export const metadata: Metadata = {
  metadataBase: new URL(SITE),
  title: { default: NAME, template: `%s | ${NAME}` },
  description: "Find and book Haitian barbers.",
  openGraph: { siteName: NAME, type: "website", images: ["/og.png"] },
  appleWebApp: { capable: true, statusBarStyle: "default", title: NAME },
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/apple-touch-icon.png" },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  colorScheme: "light dark",
  viewportFit: "cover",
  themeColor: "#F4F4F4",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head><link rel="preload" href="/fonts/spray-paint.woff2" as="font" type="font/woff2" crossOrigin="" /><script dangerouslySetInnerHTML={{ __html: THEME_SCRIPT }} /></head>
      <body>
        <AppProvider>
          <Words><Shell>{children}</Shell></Words>
        </AppProvider>
      </body>
    </html>
  );
}
