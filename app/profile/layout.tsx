import type { Metadata } from "next";
import ProfileFrame from "@/components/profile-frame";

export const metadata: Metadata = { title: "Profile", robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <ProfileFrame>{children}</ProfileFrame>; }
