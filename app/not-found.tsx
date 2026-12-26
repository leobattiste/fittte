"use client";
import Link from "next/link";
import { Empty, linkButton } from "@/components/ui";
import { t } from "@/lib/i18n";

export default function NotFound() {
  return <Empty page title={t("This page doesn't exist")} text={t("The link may be old, or the page may have been removed.")} action={<div className="flex gap-2"><Link href="/barbers" className={linkButton.filled}>{t("Find a barber")}</Link><Link href="/help" className={linkButton.tinted}>{t("Get help")}</Link></div>} />;
}
