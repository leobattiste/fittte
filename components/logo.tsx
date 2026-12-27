import Link from "next/link";
import { NAME } from "@/lib/site";

/** The wordmark. The app icon is its first letter. */
export function Logo({ href = "/", className = "" }: { href?: string; className?: string }) {
  return <Link href={href} aria-label={NAME} className={`-my-3 inline-block whitespace-nowrap py-3 ${className}`}><span className="text-[24px] leading-none" style={{ fontFamily: "'Rubik Spray Paint', system-ui" }}>{NAME.toLowerCase()}</span></Link>;
}
