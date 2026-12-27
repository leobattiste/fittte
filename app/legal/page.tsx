"use client";
import Link from "next/link";
import { NavBar } from "@/components/ui";
import { t } from "@/lib/i18n";
import { CaretRight } from "@/components/icons";

const DOCS = [
  { href: "/legal/terms", label: "Terms of service" },
  { href: "/legal/privacy", label: "Privacy policy" },
  { href: "/legal/guidelines", label: "Community guidelines" },
  { href: "/legal/cookies", label: "Cookie policy" },
];

/** Legal index: Terms, privacy and rules. */
export default function LegalIndex() {
  return (
    <div className="mx-auto w-full max-w-[680px]">
      <NavBar title={t("Legal")} />
      <ul className="group-list mx-4">
        {DOCS.map((d) => (
          <li key={d.href}>
            <Link href={d.href} className="flex min-h-[52px] items-center gap-3 px-4 text-body"><span className="flex-1">{t(d.label)}</span><CaretRight className="h-5 w-5 text-faint" /></Link>
          </li>
        ))}
      </ul>
      <p className="px-8 pt-3 text-footnote text-muted">{t("These are in English, so there is one version that counts. Questions? Write to us in any language.")}</p>
    </div>
  );
}
