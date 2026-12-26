"use client";
import { useMemo, useState } from "react";
import { Faqs } from "@/components/landing";
import { Search } from "@/components/icons";
import { linkButton } from "@/components/ui";
import { t } from "@/lib/i18n";
import { HELP } from "@/lib/help";
import { SUPPORT_EMAIL } from "@/lib/site";

export default function Help() {
  const [q, setQ] = useState("");
  const found = useMemo(() => { const n = q.trim().toLowerCase(); return HELP.map(([topic, items]) => [topic, items.filter(([a, b]) => !n || `${t(a)} ${t(b)}`.toLowerCase().includes(n))] as const).filter(([, items]) => items.length); }, [q]);
  return (
    <div className="px-4 pb-8">
      <h1 className="text-largetitle font-bold">{t("Help Center")}</h1>
      <label className="field-box mt-3 flex h-[50px] items-center gap-2.5 rounded-full bg-chip px-4"><Search className="h-6 w-6 shrink-0 text-muted" /><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder={t("Search help")} aria-label={t("Search help")} className="min-w-0 flex-1 bg-transparent text-body outline-none" /></label>
      {found.map(([topic, items]) => <section key={topic} className="pt-7"><h2 className="px-4 pb-2 text-subhead text-muted">{t(topic)}</h2><Faqs items={items} /></section>)}
      {!found.length && <p className="pt-7 text-body text-muted" role="status">{t("No answers found. Try other words, or write to us.")}</p>}
      <div className="card mt-7 p-4"><h2 className="text-headline">{t("Still need help?")}</h2><p className="mt-1 text-subhead text-muted">{t("Write to {email}. We answer within 1 to 2 business days.", { email: SUPPORT_EMAIL })}</p><a href={`mailto:${SUPPORT_EMAIL}`} className={`${linkButton.tinted} mt-3`}>{t("Email us")}</a></div>
    </div>
  );
}
