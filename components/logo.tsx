import Link from "next/link";
import { NAME } from "@/lib/site";

/** The wordmark. The app icon is its first letter. */
export function Logo({ href = "/", className = "", spray }: { href?: string; className?: string; /** Sprayed on letter by letter, like the app opening. */ spray?: boolean }) {
  return <Link href={href} aria-label={NAME} className={`-my-3 inline-block whitespace-nowrap py-3 ${className}`}><span className="text-[24px] leading-none" style={{ fontFamily: "'Rubik Spray Paint', system-ui" }}>{spray ? [...NAME.toLowerCase()].map((c, i) => <span key={i} aria-hidden className="spray" style={{ animationDelay: `${i * 0.115}s` }}>{c}</span>) : NAME.toLowerCase()}</span></Link>;
}
