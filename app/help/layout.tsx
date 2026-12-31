import type { Metadata } from "next";

export const metadata: Metadata = { title: "Help Center", description: "Answers about booking, deposits, gift cards and barber pages.", alternates: { canonical: "/help" } };
export default function Layout({ children }: { children: React.ReactNode }) { return children; }
