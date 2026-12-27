"use client";
import { useState } from "react";
import { t } from "@/lib/i18n";
import { MagicWand } from "./icons";
import { Button, Sheet } from "./ui";

/** A first draft made from what the barber already filled in, to change before it's used. `draft(words, n)` gives version `n`. */
export function WriteForMe({ title, draft, max, onUse }: { title: string; draft: (words: string, n: number) => string; max: number; onUse: (text: string) => void }) {
  const [open, setOpen] = useState(false), [words, setWords] = useState(""), [n, setN] = useState(0), [text, setText] = useState("");
  const make = (w: string, k: number) => { setN(k); setText(draft(w, k).slice(0, max)); };
  return (
    <>
      <button type="button" onClick={() => { make(words, n); setOpen(true); }} className="pressable mt-2 inline-flex min-h-[44px] items-center gap-2 rounded-full glass-ctl px-4 text-subhead"><MagicWand className="h-5 w-5" />{t("Write it for me")}</button>
      <Sheet open={open} onClose={() => setOpen(false)} title={title} detent="auto">
        <div className="space-y-4 px-4">
          <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Anything to mention? A few words.")}</span><input className="field" value={words} maxLength={120} placeholder={t("no rushing, kids welcome")} onChange={(e) => { setWords(e.target.value); make(e.target.value, n); }} /></label>
          <label className="block"><span className="block px-4 pb-2 text-subhead text-muted">{t("Draft")}</span><textarea rows={6} className="field-area" maxLength={max} value={text} onChange={(e) => setText(e.target.value)} /><span className="block px-4 pt-1.5 text-footnote text-muted">{t("Made from your page. Change anything before you use it.")}</span></label>
          <div className="flex gap-2"><Button variant="tinted" className="flex-1" onClick={() => make(words, n + 1)}>{t("Another one")}</Button><Button className="flex-1" disabled={!text.trim()} onClick={() => { onUse(text.trim()); setOpen(false); }}>{t("Use this")}</Button></div>
        </div>
      </Sheet>
    </>
  );
}
