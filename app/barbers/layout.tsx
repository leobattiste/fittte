import type { Metadata } from "next";

export const metadata: Metadata = { title: "Find a barber", description: "See real cuts, prices and open times from barbers near you, and book in a minute.", alternates: { canonical: "/barbers" } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
