import Link from "next/link";
import { NavBar } from "@/components/ui";
import { ChevronRight } from "@/components/hi";

export const metadata = { title: "Legal | fittte" };

const DOCS = [
  { href: "/legal/terms", label: "Terms of service" },
  { href: "/legal/privacy", label: "Privacy policy" },
  { href: "/legal/guidelines", label: "Community guidelines" },
];

/** Legal index: Terms, Privacy and Community guidelines. */
export default function LegalIndex() {
  return (
    <div className="mx-auto w-full max-w-[680px]">
      <NavBar title="Legal" />
      <ul className="group-list mx-4">
        {DOCS.map((d) => (
          <li key={d.href}>
            <Link href={d.href} className="flex min-h-[52px] items-center gap-3 px-4 text-body"><span className="flex-1">{d.label}</span><ChevronRight className="h-5 w-5 text-faint" /></Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
