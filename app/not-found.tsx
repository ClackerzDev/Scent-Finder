import Link from "next/link";

export default function NotFound() {
  return (
    <main className="mx-auto max-w-2xl px-8 py-24 text-center">
      <p className="mb-4 text-sm uppercase tracking-widest text-champagne">
        404
      </p>
      <h1 className="mb-4 text-3xl font-bold">
        We could not find that scent.
      </h1>
      <p className="mb-8 text-zinc-400">
        It may have been removed, or the link may be incorrect.
      </p>
      <div className="flex justify-center gap-4">
        <Link
          href="/finder"
          className="rounded-lg bg-champagne px-6 py-3 font-semibold text-zinc-950 transition hover:bg-champagne/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          Browse the finder
        </Link>
        <Link
          href="/"
          className="rounded-lg border border-zinc-700 px-6 py-3 transition hover:bg-zinc-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          Back to home
        </Link>
      </div>
    </main>
  );
}
