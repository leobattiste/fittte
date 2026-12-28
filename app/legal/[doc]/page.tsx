import { notFound } from "next/navigation";
import type { Metadata } from "next";

import { DOCS } from "@/lib/legal";

export async function generateMetadata({ params }: { params: Promise<{ doc: string }> }): Promise<Metadata> { return { title: DOCS[(await params).doc]?.title }; }

export default async function Legal({ params }: { params: Promise<{ doc: string }> }) {
  const { doc } = await params;
  const d = Object.hasOwn(DOCS, doc) ? DOCS[doc] : undefined;
  if (!d) notFound();
  const slug = (h: string) => h.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "");
  return (
    // Desktop: the text column keeps a reading width; a contents list stays in view on the right
    <div className="lg:!max-w-none lg:grid lg:grid-cols-[minmax(0,680px)_240px] lg:items-start lg:gap-x-16">
      <div className="min-w-0">
        <h1 className="px-4 text-title3 font-semibold">{d.title}</h1>
        <article className="space-y-5 px-4 pb-10 pt-2">
          {d.body.map(([h, p]) => (
            <section key={h} id={slug(h)} className="scroll-mt-6">
              <h2 className="text-headline">{h}</h2>
              <p className="mt-1 text-body leading-6 text-ink/85">{p}</p>
            </section>
          ))}
        </article>
      </div>
      <nav aria-label="Contents" className="hidden lg:sticky lg:top-6 lg:block lg:pt-3">
        <p className="text-subhead font-semibold">Contents</p>
        <ul className="mt-2 flex flex-col border-l border-line">
          {d.body.map(([h]) => (
            <li key={h}><a href={`#${slug(h)}`} className="-ml-px block border-l border-transparent py-1.5 pl-4 text-subhead text-muted hover:border-ink hover:text-ink">{h}</a></li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
