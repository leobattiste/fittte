"use client";
import * as Sentry from "@sentry/nextjs";
import { useEffect } from "react";

export default function GlobalError({ error }: { error: Error & { digest?: string } }) {
  useEffect(() => { Sentry.captureException(error); }, [error]);
  return (
    <html lang="en">
      <body style={{ fontFamily: "system-ui, sans-serif", padding: 24, colorScheme: "light dark" }}>
        <h1 style={{ fontSize: 35, fontWeight: 700 }}>Something went wrong</h1>
        <p style={{ opacity: .7, marginTop: 8 }}>The error was reported. Try reloading the page.</p>
        <button onClick={() => location.reload()} style={{ marginTop: 16, height: 46, padding: "0 20px", borderRadius: 999, background: "#111", color: "#fff", border: 0 }}>Reload</button>
      </body>
    </html>
  );
}
