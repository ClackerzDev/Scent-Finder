import type { Metadata } from "next";
import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getFragrance, listCatalog } from "@/lib/dal/catalog";
import { formatPrice } from "@/lib/config";
import type { NoteLayer } from "@/lib/catalog/types";
import { FeedbackPanel } from "@/components/feedback-panel";

type Params = Promise<{ id: string }>;

export async function generateStaticParams() {
  const catalog = await listCatalog();
  return catalog.map((scent) => ({ id: scent.slug }));
}

export async function generateMetadata({
  params,
}: {
  params: Params;
}): Promise<Metadata> {
  const { id } = await params;
  const scent = await getFragrance(id);

  if (!scent) {
    return {
      title: "Fragrance not found — Scent Match",
      robots: { index: false },
    };
  }

  // Numeric URLs are kept for old links, but the slug is the canonical page.
  const isLegacyNumeric = id !== scent.slug;

  return {
    title: `${scent.name} by ${scent.brand} — Scent Match`,
    description: scent.description,
    alternates: { canonical: `/scent/${scent.slug}` },
    ...(isLegacyNumeric ? { robots: { index: false } } : {}),
  };
}

const LAYERS: { key: NoteLayer; label: string; hint: string }[] = [
  { key: "top", label: "Top", hint: "The opening" },
  { key: "heart", label: "Heart", hint: "The core" },
  { key: "base", label: "Base", hint: "The dry-down" },
];

// The shell stays synchronous so navigation is instant. `params` is URL data
// under Cache Components, so the component that awaits it sits in Suspense.
export default function ScentDetailPage({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-5xl px-6 py-10 md:px-10 md:py-14">
      <Link
        href="/finder"
        className="inline-flex items-center gap-2 text-[11px] uppercase tracking-[0.22em] text-champagne transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
      >
        <span aria-hidden>&larr;</span> Back to the finder
      </Link>

      <Suspense fallback={<DetailFallback />}>
        <ScentDetail params={params} />
      </Suspense>
    </main>
  );
}

async function ScentDetail({ params }: { params: Params }) {
  const { id } = await params;
  const scent = await getFragrance(id);

  if (!scent) {
    notFound();
  }

  return (
    <>
      <article className="relative mt-8 overflow-hidden rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-10">
        <span
          aria-hidden
          className="pointer-events-none absolute -right-24 -top-32 h-72 w-72 rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle at 50% 50%, rgba(201,185,154,0.18), transparent 68%)",
          }}
        />

        <div className="relative flex flex-wrap items-start justify-between gap-6">
          <div className="max-w-2xl">
            <p className="text-[10px] uppercase tracking-[0.32em] text-champagne">
              {scent.brand}
            </p>
            <h1 className="mt-4 text-[clamp(2.4rem,5vw,3.8rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.04em]">
              {scent.name}
            </h1>
            <p className="mt-3 text-[11px] uppercase tracking-[0.2em] text-bone/55">
              {scent.concentration} · {scent.audience}
            </p>
            <p className="mt-6 text-[15px] leading-[1.75] text-bone/70">
              {scent.description}
            </p>
          </div>

          <span
            aria-hidden
            className="flex h-16 w-16 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-xl font-semibold text-champagne"
          >
            {scent.brand.charAt(0)}
          </span>
        </div>

        <div className="relative mt-8 flex flex-wrap items-end justify-between gap-4 border-t border-white/[0.07] pt-6">
          <div>
            <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
              Indicative price
            </p>
            <p className="mt-1 text-2xl font-semibold">
              {formatPrice(scent.pricePhp)}
            </p>
            <p className="mt-1 text-[11px] text-bone/55">
              Estimate updated {scent.priceUpdatedAt}. Retailers vary.
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            {scent.families.map((family) => (
              <span
                key={family}
                className="rounded-full border border-champagne/30 bg-champagne/10 px-3 py-1 text-[10px] uppercase tracking-[0.14em] text-champagne"
              >
                {family}
              </span>
            ))}
          </div>
        </div>
      </article>

      <section aria-labelledby="profile-heading" className="mt-6">
        <h2 id="profile-heading" className="sr-only">
          Fragrance profile
        </h2>
        <dl className="grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
          {[
            { label: "Occasion", value: scent.occasions.join(" · ") },
            { label: "Season", value: scent.season },
            { label: "Longevity", value: scent.longevity },
            { label: "Sillage", value: scent.sillage },
          ].map((fact) => (
            <div key={fact.label} className="bg-ink p-5">
              <dt className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
                {fact.label}
              </dt>
              <dd className="mt-2 text-sm text-bone/85">{fact.value}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section aria-labelledby="notes-heading" className="mt-10">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <h2
            id="notes-heading"
            className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold uppercase leading-none tracking-[-0.03em]"
          >
            Notes
          </h2>
          <p className="text-[11px] uppercase tracking-[0.2em] text-bone/55">
            {scent.noteCount} notes · {scent.dominantNotes.length} dominant
          </p>
        </div>

        <div className="mt-6 grid gap-4 md:grid-cols-3">
          {LAYERS.map((layer) => {
            const layerNotes = scent.notes[layer.key];
            return (
              <div
                key={layer.key}
                className="rounded-2xl border border-white/10 bg-white/[0.02] p-5"
              >
                <p className="text-[10px] uppercase tracking-[0.26em] text-champagne/80">
                  {layer.label}
                </p>
                <p className="mt-1 text-[11px] text-bone/55">{layer.hint}</p>

                {layerNotes.length === 0 ? (
                  <p className="mt-4 text-xs text-bone/55">Not listed.</p>
                ) : (
                  <ul className="mt-4 flex flex-wrap gap-2">
                    {layerNotes.map((note) => {
                      const dominant = scent.dominantNotes.includes(note);
                      return (
                        <li
                          key={note}
                          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${
                            dominant
                              ? "border-champagne/35 bg-champagne/10 text-bone"
                              : "border-white/10 text-bone/75"
                          }`}
                        >
                          {dominant ? (
                            <span
                              aria-hidden
                              className="h-1.5 w-1.5 rounded-full bg-champagne"
                            />
                          ) : null}
                          {note}
                          {dominant ? (
                            <span className="sr-only"> (dominant)</span>
                          ) : null}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </div>
            );
          })}
        </div>

        <p className="mt-6 text-[11px] leading-relaxed text-bone/55">
          Note pyramids are summarised from public fragrance information and may
          not match every batch or concentration. Prices are indicative and not
          quotes. Check the retailer and the manufacturer&apos;s ingredient list
          before buying.
        </p>
      </section>

      <FeedbackPanel slug={scent.slug} fragranceName={scent.name} />

      <div className="mt-10">
        <Link
          href="/finder"
          className="inline-flex items-center gap-2 rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          Keep browsing
          <span aria-hidden>&rarr;</span>
        </Link>
      </div>
    </>
  );
}

function DetailFallback() {
  return (
    <div aria-busy="true" aria-label="Loading fragrance" className="mt-8">
      <div className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-10">
        <div className="h-3 w-24 rounded bg-white/10" />
        <div className="mt-5 h-12 w-2/3 rounded bg-white/10" />
        <div className="mt-4 h-3 w-40 rounded bg-white/5" />
        <div className="mt-8 h-4 w-full max-w-xl rounded bg-white/5" />
        <div className="mt-3 h-4 w-4/5 max-w-lg rounded bg-white/5" />
        <div className="mt-10 flex items-center justify-between border-t border-white/10 pt-6">
          <div>
            <div className="h-3 w-24 rounded bg-white/5" />
            <div className="mt-3 h-7 w-28 rounded bg-white/10" />
          </div>
          <div className="flex gap-2">
            <div className="h-7 w-16 rounded-full bg-white/5" />
            <div className="h-7 w-24 rounded-full bg-white/5" />
          </div>
        </div>
      </div>
      <div className="mt-6 grid gap-px overflow-hidden rounded-2xl border border-white/10 bg-white/10 sm:grid-cols-2 lg:grid-cols-4">
        {["Occasion", "Season", "Longevity", "Sillage"].map((label) => (
          <div key={label} className="bg-ink p-5">
            <div className="h-3 w-20 rounded bg-white/5" />
            <div className="mt-3 h-4 w-24 rounded bg-white/10" />
          </div>
        ))}
      </div>
    </div>
  );
}
