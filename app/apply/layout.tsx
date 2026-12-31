import type { Metadata } from "next";

export const metadata: Metadata = { title: "Become a barber", description: "Your own page with your cuts, prices and hours. Clients book themselves while you work. 14 days free.", alternates: { canonical: "/apply" } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
