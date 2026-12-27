"use client";
import Link from "next/link";
import { t } from "@/lib/i18n";
import { Broom, Gear } from "./icons";
import { Button, Dropdown, Sheet } from "./ui";

const round = "glass-ctl pressable grid h-11 w-11 shrink-0 place-items-center rounded-full disabled:text-faint";
/** The first row of Notifications and Messages: what to show, then clear and settings. */
export function ListTop<T extends string>({ label, value, onPick, options, clear, onClear, settings, href }: { label: string; value: T; onPick: (v: T) => void; options: [T, string][]; clear: string; /** Missing: nothing to clear. */ onClear?: () => void; settings: string; href: string }) {
  return <div className="flex items-center gap-2 px-4"><Dropdown label={label} value={value} onPick={onPick} options={options} className="!h-11" />
    <span className="flex-1" /><button type="button" aria-label={clear} title={clear} disabled={!onClear} onClick={onClear} className={round}><Broom className="h-6 w-6" /></button>
    <Link href={href} aria-label={settings} title={settings} className={round}><Gear className="h-6 w-6" /></Link></div>;
}
/** Asks once before clearing. */
export function ClearSheet({ open, onClose, title, text, onClear, word }: { open: boolean; onClose: () => void; title: string; text: string; onClear: () => void; word?: string }) {
  return <Sheet open={open} onClose={onClose} title={title} detent="auto"><div className="px-4"><p className="px-4 text-body">{text}</p><Button variant="danger" className="mt-4 w-full" onClick={() => { onClose(); onClear(); }}>{word ?? t("Clear")}</Button></div></Sheet>;
}
