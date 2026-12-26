"use client";
import { Dropdown } from "./ui";

/** Rows of a Group used by Edit profile and the service editor. */
export function Field({ label, value, onChange, prefix, placeholder }: { label: string; value: string; onChange: (v: string) => void; prefix?: string; placeholder?: string }) {
  return (
    <label className="flex min-h-[52px] items-center gap-3 px-4">
      <span className="w-24 text-body">{label}</span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-0.5">
        {prefix && <span className="text-body text-muted">{prefix}</span>}
        <input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
          className={(prefix ? "fit max-w-full" : "min-w-0 flex-1") + " bg-transparent text-right text-body text-muted focus:text-ink focus:outline-none"} />
      </span>
    </label>
  );
}

export function Select({ label, value, onChange, options, placeholder = "Not set" }: { label: string; value: string; onChange: (v: string) => void; options: [string, string][]; placeholder?: string }) {
  return <div className="flex min-h-[60px] items-center justify-between gap-3 px-4"><span className="text-body">{label}</span><Dropdown label={label} className="max-w-[62%]" value={value} onPick={onChange} options={[["", placeholder], ...options]} /></div>;
}
