import Link from "next/link";
import { NAME } from "@/lib/site";

/** The wordmark. The app icon is its first letter. */
export function Logo({ href = "/", className = "", write }: { href?: string; className?: string; /** Written by hand as the page opens, like the app opening. */ write?: boolean }) {
  return <Link href={href} aria-label={NAME} className={`-my-3 inline-block whitespace-nowrap py-3 ${className}`}><span className={`text-[34px] leading-none ${write ? "write" : ""}`} style={{ fontFamily: "Rochester, cursive" }}>{NAME}</span></Link>;
}
