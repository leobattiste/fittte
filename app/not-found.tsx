import Link from "next/link";

export default function NotFound() {
  return (
    <div className="flex flex-col items-start px-4 pt-6">
      <p className="text-subhead text-muted">Page not found</p>
      <h1 className="mt-1 text-largetitle font-bold">This page doesn&apos;t exist</h1>
      <p className="mt-2 text-body text-muted">The link may be old, or the page may have been removed.</p>
      <div className="mt-5 flex gap-2">
        <Link href="/partners" className="pressable grid h-[50px] place-items-center rounded-full bg-ink px-5 text-body text-paper">Find a partner</Link>
        <Link href="/help" className="pressable grid h-[50px] place-items-center rounded-full bg-chip px-5 text-body">Get help</Link>
      </div>
    </div>
  );
}
