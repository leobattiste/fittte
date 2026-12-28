import Link from "next/link";
import { LOGO, LOGO_HEIGHT, LOGO_WIDTH } from "@/lib/logo";
import { NAME } from "@/lib/site";

/** The same customized ZCOOL KuaiLe outlines used by the native splash and icon. */
export function Wordmark({ className = "", write = false }: { className?: string; write?: boolean }) {
  return <svg role="img" aria-label={NAME} viewBox={`0 0 ${LOGO_WIDTH} ${LOGO_HEIGHT}`} className={`${write ? "write " : ""}${className}`} fill="currentColor">
    {LOGO.map((letter, i) => <path key={i} d={letter.d} />)}
  </svg>;
}

export function Logo({ href = "/", className = "", write }: { href?: string; className?: string; write?: boolean }) {
  return <Link href={href} aria-label={NAME} className={`-my-3 inline-block py-3 ${className}`}><Wordmark write={write} className="h-[34px] w-auto" /></Link>;
}
