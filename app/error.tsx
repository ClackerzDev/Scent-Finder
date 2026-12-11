"use client";

import Link from "next/link";
import { useEffect } from "react";

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Replace with the project's error reporter in Phase 5.
    console.error(error);
  }, [error]);

  return (
    <main className="mx-auto max-w-2xl px-8 py-24 text-center">
      <p className="mb-4 text-sm uppercase tracking-widest text-champagne">
        Something went wrong
      </p>
      <h1 className="mb-4 text-3xl font-bold">
        We could not load this page.
      </h1>
      <p className="mb-8 text-zinc-400">
        Try again. If the problem continues, come back in a moment.
      </p>
      <div className="flex justify-center gap-4">
        <button
          type="button"
          onClick={reset}
          className="rounded-lg bg-champagne px-6 py-3 font-semibold text-zinc-950 transition hover:bg-champagne/90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          Try again
        </button>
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
