import type { Metadata } from "next";
import MessagesFrame from "@/components/messages-frame";

export const metadata: Metadata = { title: "Messages", robots: { index: false } };
export default function Layout({ children }: { children: React.ReactNode }) { return <MessagesFrame>{children}</MessagesFrame>; }
