"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatPrice } from "@/lib/config";
import {
  clearPreferences,
} from "@/lib/matching/storage";
import { collapseFeaturedNoteLabels } from "@/lib/matching/featured-notes";
import { useStoredPreferences } from "@/lib/matching/use-preferences";
import type {
  Recommendation,
  RecommendationResponse,
  RecommendationSummary,
} from "@/lib/matching/types";

type Status = "loading" | "ready" | "stale" | "error";

const AUDIENCE_LABELS: Record<string, string> = {
  any: "Any audience",
  masculine: "Masculine",
  feminine: "Feminine",
  unisex: "Unisex",
};

function isErrorPayload(value: unknown): value is { error: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof (value as { error?: unknown }).error === "string"
  );
}

function isRecommendationResponse(
  value: unknown
): value is RecommendationResponse {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Record<string, unknown>;
  return (
    Array.isArray(payload.results) &&
    typeof payload.matchCount === "number" &&
    typeof payload.excludedCount === "number" &&
    typeof payload.catalogCount === "number" &&
    typeof payload.limit === "number" &&
    typeof payload.summary === "object" &&
    payload.summary !== null
  );
}

function SummaryPills({ summary }: { summary: RecommendationSummary }) {
  const pills: { label: string; tone: "love" | "must" | "avoid" | "meta" }[] = [
    ...summary.lovedFamilies.map((family) => ({
      label: family,
      tone: "love" as const,
    })),
    ...collapseFeaturedNoteLabels(summary.lovedNotes).map((note) => ({
      label: note.label,
      tone: "love" as const,
    })),
    ...summary.mustHaveFamilies.map((family) => ({
      label: `Must: ${family}`,
      tone: "must" as const,
    })),
    ...summary.mustHaveNotes.map((note) => ({
      label: `Must: ${note.name}`,
      tone: "must" as const,
    })),
  ];

  if (summary.occasion) {
    pills.push({ label: summary.occasion, tone: "meta" });
  }
  if (summary.season) {
    pills.push({ label: summary.season, tone: "meta" });
  }
  pills.push({
    label:
      summary.maxPricePhp === null
        ? "No budget limit"
        : `Up to ${formatPrice(summary.maxPricePhp)}`,
    tone: "meta",
  });
  pills.push({
    label: AUDIENCE_LABELS[summary.audience] ?? summary.audience,
    tone: "meta",
  });

  const avoided =
    summary.avoidedFamilyCount + summary.avoidedNoteCount > 0
      ? `${summary.avoidedFamilyCount} ${
          summary.avoidedFamilyCount === 1 ? "family" : "families"
        } + ${summary.avoidedNoteCount} ${
          summary.avoidedNoteCount === 1 ? "note" : "notes"
        } avoided`
      : null;
  if (avoided) pills.push({ label: avoided, tone: "avoid" });

  const toneClass = (tone: (typeof pills)[number]["tone"]) => {
    if (tone === "love") {
      return "border-champagne/30 bg-champagne/10 text-champagne";
    }
    if (tone === "must") {
      return "border-champagne bg-champagne text-ink";
    }
    if (tone === "avoid") {
      return "border-bone/25 bg-bone/[0.06] text-bone/60";
    }
    return "border-white/10 bg-white/[0.02] text-bone/60";
  };

  return (
    <div className="flex flex-wrap gap-2">
      {pills.map((pill) => (
        <span
          key={`${pill.tone}-${pill.label}`}
          className={`rounded-full border px-3 py-1 text-[10px] uppercase tracking-[0.12em] ${toneClass(
            pill.tone
          )}`}
        >
          {pill.label}
        </span>
      ))}
    </div>
  );
}

function MatchCard({
  item,
  rank,
}: {
  item: Recommendation;
  rank: number;
}) {
  const percent = Math.min(100, Math.max(0, item.matchPercent));

  return (
    <article className="relative overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:border-champagne/30 md:p-6">
      <span
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-24 h-52 w-52 rounded-full blur-3xl"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(201,185,154,0.16), transparent 68%)",
        }}
      />

      <div className="relative flex flex-wrap items-start justify-between gap-4">
        <div className="flex items-baseline gap-3">
          <span className="text-[10px] uppercase tracking-[0.22em] text-bone/35">
            {String(rank).padStart(2, "0")}
          </span>
          <div>
            <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
              {item.brand}
            </p>
            <h3 className="mt-1 text-[1.35rem] font-semibold leading-[1.1] tracking-[-0.01em]">
              {item.name}
            </h3>
            <p className="mt-1 text-[11px] text-bone/45">
              {item.concentration} · {item.audience}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="text-[1.6rem] font-semibold leading-none text-champagne">
            {percent}
            <span className="text-sm">%</span>
          </p>
          <p className="mt-1 text-[9px] uppercase tracking-[0.2em] text-bone/40">
            match
          </p>
        </div>
      </div>

      <div
        className="relative mt-4 h-1.5 overflow-hidden rounded-full bg-white/10"
        role="img"
        aria-label={`${percent}% match`}
      >
        <span
          className="block h-full rounded-full bg-champagne"
          style={{ width: `${percent}%` }}
        />
      </div>

      <div className="relative mt-4 flex flex-wrap gap-2">
        {item.occasions.map((occasion) => (
          <span
            key={occasion}
            className="rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-bone/55"
          >
            {occasion}
          </span>
        ))}
        {item.families.map((family) => (
          <span
            key={family}
            className="rounded-full border border-champagne/20 bg-champagne/[0.05] px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-champagne/80"
          >
            {family}
          </span>
        ))}
      </div>

      <p className="relative mt-3 text-[10px] uppercase tracking-[0.16em] text-bone/40">
        {item.season} · {item.longevity} · {item.sillage}
      </p>

      {item.matchedNotes.length > 0 ? (
        <div className="relative mt-4">
          <p className="text-[9px] uppercase tracking-[0.22em] text-bone/40">
            Matched notes
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {item.matchedNotes.map((note) => (
              <span
                key={note}
                className="rounded-full bg-champagne/10 px-2.5 py-1 text-[10px] text-champagne"
              >
                {note}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <ul className="relative mt-4 space-y-1.5 text-xs leading-relaxed text-bone/60">
        {item.reasons.map((reason) => (
          <li key={reason} className="flex gap-2">
            <span
              aria-hidden
              className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-champagne/70"
            />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      <div className="relative mt-5 flex flex-wrap items-end justify-between gap-4 border-t border-white/[0.07] pt-4">
        <div>
          <p className="text-[9px] uppercase tracking-[0.22em] text-bone/40">
            Indicative price
          </p>
          <p className="mt-1 text-lg font-semibold text-bone">
            {formatPrice(item.pricePhp)}
          </p>
          <p className="mt-0.5 text-[10px] text-bone/40">
            Estimate updated {item.priceUpdatedAt}
          </p>
        </div>
        <Link
          href={`/scent/${item.slug}`}
          className="inline-flex items-center gap-2 rounded-full bg-champagne px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          View details
          <span aria-hidden>&rarr;</span>
        </Link>
      </div>
    </article>
  );
}

function QuizLink({
  children,
  onClick,
}: {
  children: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
    >
      {children}
    </button>
  );
}

export function ResultsClient() {
  const router = useRouter();
  const preferences = useStoredPreferences();
  const [status, setStatus] = useState<Status>("loading");
  const [data, setData] = useState<RecommendationResponse | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!preferences) return;

    let cancelled = false;
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);

    const run = async () => {
      try {
        const response = await fetch("/api/quiz/recommendations", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(preferences),
          cache: "no-store",
          signal: controller.signal,
        });

        const payload: unknown = await response.json().catch(() => null);

        if (!response.ok) {
          if (cancelled) return;
          if (
            response.status === 400 &&
            isErrorPayload(payload) &&
            payload.error === "unknown_preference"
          ) {
            setStatus("stale");
          } else if (response.status === 429) {
            setStatus("error");
            setMessage(
              "Too many requests. Wait a moment, then try again."
            );
          } else {
            setStatus("error");
            setMessage("We couldn't build your matches right now.");
          }
          return;
        }

        if (!isRecommendationResponse(payload)) {
          if (!cancelled) {
            setStatus("error");
            setMessage("We received an unexpected response. Try again.");
          }
          return;
        }

        if (!cancelled) {
          setData(payload);
          setStatus("ready");
        }
      } catch (error) {
        if (cancelled) return;
        const aborted =
          error instanceof Error && error.name === "AbortError";
        setStatus("error");
        setMessage(
          aborted
            ? "That took too long. Check your connection and try again."
            : "We couldn't reach the matching service. Try again."
        );
      } finally {
        window.clearTimeout(timeout);
      }
    };

    void run();

    return () => {
      cancelled = true;
      controller.abort();
      window.clearTimeout(timeout);
    };
  }, [preferences, attempt]);

  const retake = () => {
    clearPreferences();
    router.push("/quiz");
  };

  if (preferences === null) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-14 md:px-10 md:py-20">
        <p className="text-[10px] uppercase tracking-[0.4em] text-bone/55">
          The quiz · results
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
          No saved
          <span className="block text-champagne">answers.</span>
        </h1>
        <p className="mt-6 max-w-lg text-sm leading-relaxed text-bone/55">
          The quiz keeps your answers in this browser. Nothing is here yet, so
          start with the four questions.
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <QuizLink onClick={() => router.push("/quiz")}>
            Take the quiz
          </QuizLink>
          <Link
            href="/finder"
            className="inline-flex items-center rounded-full border border-white/15 px-5 py-2.5 text-[10px] uppercase tracking-[0.18em] text-bone/65 transition hover:border-bone/40 hover:text-bone"
          >
            Browse the finder
          </Link>
        </div>
      </main>
    );
  }

  if (status === "stale") {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-14 md:px-10 md:py-20">
        <p className="text-[10px] uppercase tracking-[0.4em] text-bone/55">
          The quiz · results
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
          Your answers
          <span className="block text-champagne">need a refresh.</span>
        </h1>
        <p className="mt-6 max-w-lg text-sm leading-relaxed text-bone/55">
          A note in your saved answers is no longer in the catalog. Retake the
          quiz so every filter matches the current catalog.
        </p>
        <div className="mt-8">
          <QuizLink onClick={retake}>Retake the quiz</QuizLink>
        </div>
      </main>
    );
  }

  if (status === "error") {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-14 md:px-10 md:py-20">
        <p className="text-[10px] uppercase tracking-[0.4em] text-bone/55">
          The quiz · results
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
          Something
          <span className="block text-champagne">went wrong.</span>
        </h1>
        <p className="mt-6 max-w-lg text-sm leading-relaxed text-bone/55">
          {message ?? "We couldn't build your matches right now."}
        </p>
        <div className="mt-8 flex flex-wrap gap-4">
          <button
            type="button"
            onClick={() => {
              setStatus("loading");
              setMessage(null);
              setData(null);
              setAttempt((current) => current + 1);
            }}
            className="rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
          >
            Try again
          </button>
          <Link
            href="/quiz"
            className="inline-flex items-center rounded-full border border-white/15 px-5 py-2.5 text-[10px] uppercase tracking-[0.18em] text-bone/65 transition hover:border-bone/40 hover:text-bone"
          >
            Back to the quiz
          </Link>
        </div>
      </main>
    );
  }

  if (status === "loading" || !data) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-14 md:px-10 md:py-20">
        <p className="text-[10px] uppercase tracking-[0.4em] text-bone/55">
          The quiz · results
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
          Ranking your
          <span className="block text-champagne">matches.</span>
        </h1>
        <p className="sr-only" role="status" aria-live="polite">
          Loading your matches
        </p>
        <div aria-busy="true" aria-label="Loading matches" className="mt-10 space-y-4">
          {[0, 1, 2].map((index) => (
            <div
              key={index}
              className="rounded-2xl border border-white/10 bg-white/[0.02] p-6"
            >
              <div className="h-3 w-20 rounded bg-white/10" />
              <div className="mt-4 h-8 w-1/2 rounded bg-white/10" />
              <div className="mt-4 h-2 w-full rounded bg-white/5" />
              <div className="mt-6 h-3 w-4/5 rounded bg-white/5" />
              <div className="mt-2 h-3 w-3/4 rounded bg-white/5" />
            </div>
          ))}
        </div>
      </main>
    );
  }

  const { results, matchCount, excludedCount, catalogCount, summary } = data;
  const shown = results.length;
  const noMatches = matchCount === 0;
  const truncated = shown < matchCount;

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-14 md:px-10 md:py-20">
      <header>
        <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
          <span aria-hidden className="h-px w-10 bg-bone/30" />
          The quiz · results
        </p>
        <h1 className="mt-6 text-[clamp(2.6rem,6.4vw,4.6rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
          Your
          <span className="block text-champagne">matches.</span>
        </h1>
        <p className="mt-5 max-w-2xl text-sm leading-[1.75] text-bone/55" role="status" aria-live="polite">
          {noMatches
            ? `All ${catalogCount} fragrances were removed by your hard filters.`
            : `${matchCount} of ${catalogCount} fragrances clear your hard filters.${
                truncated ? ` Showing the top ${shown}.` : ""
              }`}
          {excludedCount > 0
            ? ` ${excludedCount} ${
                excludedCount === 1 ? "scent was" : "scents were"
              } excluded.`
            : ""}
        </p>
      </header>

      <section
        aria-labelledby="brief-heading"
        className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] p-5"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2
            id="brief-heading"
            className="text-[10px] uppercase tracking-[0.26em] text-bone/55"
          >
            Your brief
          </h2>
          <button
            type="button"
            onClick={retake}
            className="text-[10px] uppercase tracking-[0.2em] text-bone/45 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
          >
            Retake quiz
          </button>
        </div>
        <div className="mt-3">
          <SummaryPills summary={summary} />
        </div>
      </section>

      {noMatches ? (
        <section className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-14 text-center">
          <p className="text-[10px] uppercase tracking-[0.3em] text-champagne/80">
            No matches
          </p>
          <h2 className="mx-auto mt-4 max-w-md text-xl font-semibold leading-snug">
            Your hard filters removed every fragrance.
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-bone/55">
            Try removing one avoided family, dropping a must-have, or raising
            the budget. Soft preferences like occasion and season never remove a
            scent on their own.
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-4">
            <QuizLink onClick={retake}>Retake the quiz</QuizLink>
            <Link
              href="/finder"
              className="inline-flex items-center rounded-full border border-white/15 px-5 py-2.5 text-[10px] uppercase tracking-[0.18em] text-bone/65 transition hover:border-bone/40 hover:text-bone"
            >
              Browse the finder
            </Link>
          </div>
        </section>
      ) : (
        <section aria-labelledby="results-heading" className="mt-8">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <h2
              id="results-heading"
              className="text-[clamp(1.5rem,3vw,2rem)] font-bold uppercase leading-none tracking-[-0.03em]"
            >
              Ranked for you
            </h2>
            <p className="text-[10px] uppercase tracking-[0.2em] text-bone/40">
              {shown} {shown === 1 ? "result" : "results"}
            </p>
          </div>

          <ol className="mt-5 space-y-4">
            {results.map((item, index) => (
              <li key={item.id}>
                <MatchCard item={item} rank={index + 1} />
              </li>
            ))}
          </ol>
        </section>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={retake}
          className="rounded-full border border-white/15 px-5 py-2.5 text-[10px] uppercase tracking-[0.18em] text-bone/65 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          Retake quiz
        </button>
        <Link
          href="/finder"
          className="text-[10px] uppercase tracking-[0.22em] text-bone/50 transition hover:text-bone"
        >
          Open the finder
        </Link>
      </div>

      <p className="mt-8 border-t border-white/[0.07] pt-6 text-[11px] leading-relaxed text-bone/45">
        Match percentages describe fit with your answers, not a universal
        ranking. Prices are indicative bottle estimates, not quotes. Fragrance
        data may be incomplete; check the manufacturer&apos;s ingredient list and
        patch-test before wearing. This is not medical advice.
      </p>
    </main>
  );
}
