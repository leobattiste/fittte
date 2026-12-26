import Link from "next/link";
import { NAME } from "@/lib/site";

/** The wordmark. The app icon is the same lettering, "HB". */
export function Logo({ href = "/", className = "" }: { href?: string; className?: string }) {
  return <Link href={href} aria-label={NAME} className={`-my-3 inline-block whitespace-nowrap py-3 ${className}`}><span className="text-[19px] leading-none" style={{ fontFamily: "'Vampiro One', system-ui" }}>{NAME}</span></Link>;
}
