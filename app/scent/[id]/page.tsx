import { Suspense } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { FRAGRANCES } from "@/data/fragrance";

type Params = Promise<{ id: string }>;

// Keep the shell synchronous so navigating here is instant. `params` is URL
// data under Cache Components, so the component that awaits it must sit inside
// a <Suspense> boundary.
export default function ScentDetailPage({ params }: { params: Params }) {
  return (
    <main className="p-8 max-w-3xl mx-auto">
      <Suspense fallback={<DetailFallback />}>
        <ScentDetail params={params} />
      </Suspense>
    </main>
  );
}

async function ScentDetail({ params }: { params: Params }) {
  // 1. Read the dynamic [id] segment from the URL (e.g., "1" from /scent/1)
  const { id } = await params;

  // 2. Find the matching fragrance (convert URL string to a number)
  const scent = FRAGRANCES.find((item) => item.id === Number(id));

  // 3. Trigger Next.js's built-in 404 page if someone visits /scent/999
  if (!scent) {
    notFound();
  }

  return (
    <>
      <Link
        href="/finder"
        className="text-sm text-champagne hover:underline inline-block mb-6"
      >
        &larr; Back to Scent Finder
      </Link>

      <div className="p-8 rounded-2xl bg-zinc-900 border border-zinc-800">
        {/* Header Metadata */}
        <div className="flex items-center justify-between mb-3">
          <span className="text-sm font-semibold uppercase tracking-widest text-champagne">
            {scent.brand}
          </span>
          <span className="text-xs px-3 py-1 rounded-full bg-zinc-800 text-zinc-300">
            {scent.occasion}
          </span>
        </div>

        {/* Fragrance Title */}
        <h1 className="text-4xl font-extrabold mb-6">{scent.name}</h1>

        {/* Note Families */}
        <div className="mb-6">
          <h2 className="text-xs uppercase tracking-wider text-zinc-400 mb-2">
            Core Families
          </h2>
          <div className="flex flex-wrap gap-2">
            {scent.notes.map((family) => (
              <span
                key={family}
                className="text-xs font-medium px-3 py-1 rounded-md bg-champagne/10 text-champagne border border-champagne/30"
              >
                {family}
              </span>
            ))}
          </div>
        </div>

        {/* Full Note Breakdown */}
        <div>
          <h2 className="text-xs uppercase tracking-wider text-zinc-400 mb-3">
            Individual Notes
          </h2>
          <div className="flex flex-wrap gap-2">
            {scent.allNotes.map((note) => (
              <span
                key={note}
                className="text-sm px-3.5 py-1.5 rounded-full bg-zinc-950 text-zinc-200 border border-zinc-800"
              >
                {note}
              </span>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}

function DetailFallback() {
  return (
    <div aria-busy="true" aria-label="Loading fragrance">
      <div className="mb-6 h-4 w-40 rounded bg-zinc-800" />
      <div className="p-8 rounded-2xl bg-zinc-900 border border-zinc-800">
        <div className="flex items-center justify-between mb-3">
          <div className="h-4 w-24 rounded bg-zinc-800" />
          <div className="h-5 w-16 rounded-full bg-zinc-800" />
        </div>
        <div className="mb-6 h-9 w-2/3 rounded bg-zinc-800" />
        <div className="mb-3 h-3 w-28 rounded bg-zinc-800" />
        <div className="mb-6 flex gap-2">
          <div className="h-6 w-16 rounded-md bg-zinc-800" />
          <div className="h-6 w-20 rounded-md bg-zinc-800" />
          <div className="h-6 w-14 rounded-md bg-zinc-800" />
        </div>
        <div className="mb-3 h-3 w-32 rounded bg-zinc-800" />
        <div className="flex flex-wrap gap-2">
          <div className="h-8 w-20 rounded-full bg-zinc-800" />
          <div className="h-8 w-24 rounded-full bg-zinc-800" />
          <div className="h-8 w-16 rounded-full bg-zinc-800" />
          <div className="h-8 w-28 rounded-full bg-zinc-800" />
        </div>
      </div>
    </div>
  );
}
