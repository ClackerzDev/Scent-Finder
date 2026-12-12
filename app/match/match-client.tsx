"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  type NoteFamily,
  type Occasion,
} from "@/lib/catalog/types";
import { formatPrice } from "@/lib/config";
import {
  MAX_BUDGET_PHP,
  PREFERENCE_LIMITS,
  recommendationPreferencesSchema,
  recommendationRequestSchema,
} from "@/lib/recommendations/input";
import type {
  AudiencePreference,
  LongevityPreference,
  RecommendationMatch,
  RecommendationOptions,
  RecommendationPreferences,
  RecommendationResponse,
  SeasonPreference,
  SillagePreference,
} from "@/lib/recommendations/types";

const STORAGE_KEY = "scent-match.match-preferences.v1";

const NOTE_BUCKETS = [
  "loveNotes",
  "likeNotes",
  "avoidNotes",
  "allergyNotes",
  "requiredNotes",
] as const;

type NoteBucket = (typeof NOTE_BUCKETS)[number];

const BUCKETS: {
  key: NoteBucket;
  label: string;
  hint: string;
  limit: number;
}[] = [
  {
    key: "loveNotes",
    label: "Love",
    hint: "Notes you actively enjoy seeing at the top of a pyramid.",
    limit: PREFERENCE_LIMITS.loveNotes,
  },
  {
    key: "likeNotes",
    label: "Like",
    hint: "Pleasant supporting notes — nice to have, not essential.",
    limit: PREFERENCE_LIMITS.likeNotes,
  },
  {
    key: "avoidNotes",
    label: "Avoid",
    hint: "Notes that lower a fragrance’s score. Not a hard filter.",
    limit: PREFERENCE_LIMITS.avoidNotes,
  },
  {
    key: "allergyNotes",
    label: "Allergy",
    hint: "Hard filter: any fragrance listing these is removed entirely.",
    limit: PREFERENCE_LIMITS.allergyNotes,
  },
  {
    key: "requiredNotes",
    label: "Must include",
    hint: "Hard filter: fragrances without these notes are removed.",
    limit: PREFERENCE_LIMITS.requiredNotes,
  },
];

const STEPS = [
  {
    number: "01",
    title: "Notes",
    blurb: "Sort the notes you love, like, avoid, or need to stay away from.",
  },
  {
    number: "02",
    title: "Taste",
    blurb: "Families, season, audience, and how you want it to wear.",
  },
  {
    number: "03",
    title: "Context",
    blurb: "Occasions and the budget you actually want to spend.",
  },
] as const;

const SEASON_OPTIONS: { value: SeasonPreference; label: string }[] = [
  { value: "any", label: "Any season" },
  { value: "warm", label: "Warm weather" },
  { value: "cool", label: "Cool weather" },
];

const AUDIENCE_OPTIONS: { value: AudiencePreference; label: string }[] = [
  { value: "any", label: "No preference" },
  { value: "masculine", label: "Masculine" },
  { value: "feminine", label: "Feminine" },
  { value: "unisex", label: "Unisex" },
];

const LONGEVITY_OPTIONS: { value: LongevityPreference; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "moderate", label: "Moderate · 6–8 h" },
  { value: "long", label: "Long · 8–10 h" },
  { value: "very-long", label: "Very long · 10+ h" },
];

const SILLAGE_OPTIONS: { value: SillagePreference; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "intimate", label: "Intimate" },
  { value: "moderate", label: "Moderate" },
  { value: "strong", label: "Strong" },
];

const BUDGET_PRESETS = [3000, 5000, 10000, 20000];

function emptyPreferences(): RecommendationPreferences {
  return {
    loveNotes: [],
    likeNotes: [],
    avoidNotes: [],
    allergyNotes: [],
    requiredNotes: [],
    families: [],
    occasions: [],
    season: "any",
    audience: "any",
    strictAudience: false,
    longevity: "any",
    sillage: "any",
  };
}

function hasTastePreference(preferences: RecommendationPreferences): boolean {
  return (
    preferences.loveNotes.length > 0 ||
    preferences.likeNotes.length > 0 ||
    preferences.requiredNotes.length > 0 ||
    preferences.families.length > 0 ||
    preferences.occasions.length > 0 ||
    preferences.season !== "any" ||
    preferences.audience !== "any" ||
    preferences.longevity !== "any" ||
    preferences.sillage !== "any"
  );
}

function sanitizePreferences(
  raw: unknown,
  options: RecommendationOptions
): RecommendationPreferences | null {
  const parsed = recommendationPreferencesSchema.safeParse(raw);
  if (!parsed.success) return null;

  const knownNotes = new Set(options.notes.map((note) => note.slug));
  const knownFamilies = new Set<string>(options.families);
  const knownOccasions = new Set<string>(options.occasions);

  const cleanNotes = (values: string[]) =>
    values.filter((value) => knownNotes.has(value));

  return {
    ...parsed.data,
    loveNotes: cleanNotes(parsed.data.loveNotes),
    likeNotes: cleanNotes(parsed.data.likeNotes),
    avoidNotes: cleanNotes(parsed.data.avoidNotes),
    allergyNotes: cleanNotes(parsed.data.allergyNotes),
    requiredNotes: cleanNotes(parsed.data.requiredNotes),
    families: parsed.data.families.filter((family): family is NoteFamily =>
      knownFamilies.has(family)
    ),
    occasions: parsed.data.occasions.filter((occasion): occasion is Occasion =>
      knownOccasions.has(occasion)
    ),
  };
}

const KIND_LABEL: Record<string, string> = {
  love: "loved",
  like: "liked",
  required: "required",
};

function CheckIcon({ className }: { className?: string }) {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden
      className={className}
    >
      <path
        d="m2.5 6.2 2.3 2.3 4.7-5"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function CloseIcon() {
  return (
    <svg width="9" height="9" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2.5 2.5l7 7m0-7-7 7"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 14 14" fill="none" aria-hidden>
      <path
        d="M3.5 10.5 10.5 3.5M5 3.5h5.5V9"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function PillGroup({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <fieldset>
      <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
        {legend}
      </legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => {
          const active = option.value === value;
          return (
            <button
              key={option.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option.value)}
              className={`rounded-full border px-4 py-2 text-[11px] tracking-[0.02em] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne ${
                active
                  ? "border-champagne bg-champagne text-ink"
                  : "border-white/12 bg-white/[0.02] text-bone/65 hover:border-bone/35 hover:text-bone"
              }`}
            >
              {option.label}
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}

function MatchCard({
  match,
  index,
}: {
  match: RecommendationMatch;
  index: number;
}) {
  const { fragrance } = match;

  return (
    <article className="relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:border-champagne/35 hover:bg-white/[0.04]">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-24 -top-24 h-52 w-52 rounded-full blur-2xl"
        style={{
          background:
            "radial-gradient(circle at 50% 50%, rgba(201,185,154,0.14), transparent 68%)",
        }}
      />

      <div className="relative flex items-start justify-between gap-4">
        <span className="text-[10px] uppercase tracking-[0.28em] text-bone/45">
          {String(index + 1).padStart(2, "0")}
        </span>
        <span className="rounded-full border border-champagne/40 bg-champagne/10 px-3 py-1 text-[11px] font-semibold text-champagne">
          {match.matchPercent}% match
        </span>
      </div>

      <div className="relative mt-4">
        <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
          {fragrance.brand}
        </p>
        <h3 className="mt-1.5 text-[1.35rem] font-semibold leading-[1.1] tracking-[-0.01em]">
          <Link
            href={`/scent/${fragrance.slug}`}
            className="transition hover:text-champagne"
          >
            {fragrance.name}
          </Link>
        </h3>
        <p className="mt-1.5 text-[11px] text-bone/55">
          {fragrance.concentration} · {fragrance.season}
        </p>
      </div>

      <ul className="relative mt-4 space-y-2">
        {match.reasons.slice(0, 4).map((reason) => (
          <li
            key={reason}
            className="flex gap-2 text-[12px] leading-relaxed text-bone/70"
          >
            <CheckIcon className="mt-[3px] shrink-0 text-champagne" />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      {match.matchedNotes.length > 0 ? (
        <div className="relative mt-4 flex flex-wrap gap-1.5">
          {match.matchedNotes.slice(0, 8).map((note) => (
            <span
              key={note.slug}
              className={`rounded-full border px-2.5 py-1 text-[10px] tracking-[0.06em] ${
                note.kind === "required"
                  ? "border-bone/30 text-bone/85"
                  : note.kind === "love"
                    ? "border-champagne/35 text-champagne/90"
                    : "border-white/10 text-bone/55"
              }`}
            >
              {note.name}
              <span className="ml-1 text-[8px] uppercase tracking-[0.12em] text-bone/40">
                {KIND_LABEL[note.kind]}
              </span>
            </span>
          ))}
        </div>
      ) : null}

      {match.avoidedNotes.length > 0 ? (
        <p className="relative mt-3 rounded-lg border border-amber-200/15 bg-amber-200/[0.04] px-3 py-2 text-[11px] leading-relaxed text-amber-100/70">
          Includes{" "}
          {match.avoidedNotes.map((note) => note.name).join(", ")}, which you
          chose to avoid — ranked lower for it.
        </p>
      ) : null}

      <div className="relative mt-auto flex items-end justify-between gap-4 border-t border-white/[0.07] pt-4">
        <div>
          <p className="text-[13px] font-semibold">
            {formatPrice(fragrance.pricePhp)}
          </p>
          <p className="mt-0.5 text-[10px] uppercase tracking-[0.16em] text-bone/45">
            Est. · {fragrance.longevity} · {fragrance.sillage}
          </p>
        </div>
        <Link
          href={`/scent/${fragrance.slug}`}
          className="group inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:text-bone"
        >
          Details
          <ArrowUpRightIcon />
        </Link>
      </div>
    </article>
  );
}

export function MatchClient({ options }: { options: RecommendationOptions }) {
  const [preferences, setPreferences] =
    useState<RecommendationPreferences>(emptyPreferences);
  const [hydrated, setHydrated] = useState(false);
  const [restored, setRestored] = useState(false);
  const [step, setStep] = useState<0 | 1 | 2>(0);
  const [activeBucket, setActiveBucket] =
    useState<NoteBucket>("loveNotes");
  const [query, setQuery] = useState("");
  const [view, setView] = useState<"quiz" | "results">("quiz");
  const [result, setResult] = useState<RecommendationResponse | null>(null);
  const [status, setStatus] = useState<"idle" | "loading" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const skipNextPersistence = useRef(false);

  // Restore saved preferences after mount, never during render: SSR has no
  // localStorage, and reading it during render would cause a hydration mismatch.
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const stored: unknown = JSON.parse(raw);
        if (
          stored &&
          typeof stored === "object" &&
          "version" in stored &&
          (stored as { version: unknown }).version === 1 &&
          "preferences" in stored
        ) {
          const clean = sanitizePreferences(
            (stored as { preferences: unknown }).preferences,
            options
          );
          if (clean) {
            // One-time restore after mount: localStorage cannot be read during
            // render without breaking hydration.
            // eslint-disable-next-line react-hooks/set-state-in-effect
            setPreferences(clean);
            setRestored(true);
          }
        }
      }
    } catch {
      // Storage can be unavailable or hold junk. Starting fresh is fine.
    }
    setHydrated(true);
  }, [options]);

  useEffect(() => {
    if (!hydrated) return;
    if (skipNextPersistence.current) {
      skipNextPersistence.current = false;
      return;
    }
    try {
      window.localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({ version: 1, preferences })
      );
    } catch {
      // Private mode or a full quota: the quiz still works without persistence.
    }
  }, [preferences, hydrated]);

  const bucketByNote = useMemo(() => {
    const map = new Map<string, NoteBucket>();
    for (const key of NOTE_BUCKETS) {
      for (const slug of preferences[key]) map.set(slug, key);
    }
    return map;
  }, [preferences]);

  const activeBucketConfig =
    BUCKETS.find((bucket) => bucket.key === activeBucket) ?? BUCKETS[0];

  const filteredNotes = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return options.notes;
    return options.notes.filter(
      (note) =>
        note.name.toLowerCase().includes(needle) ||
        note.slug.includes(needle) ||
        note.families.some((family) =>
          family.toLowerCase().includes(needle)
        )
    );
  }, [options.notes, query]);

  const rankable = hasTastePreference(preferences);
  const selectedNoteCount = NOTE_BUCKETS.reduce(
    (sum, key) => sum + preferences[key].length,
    0
  );

  function toggleNote(slug: string) {
    setPreferences((prev) => {
      const current = prev[activeBucket];
      if (current.includes(slug)) {
        return {
          ...prev,
          [activeBucket]: current.filter((value) => value !== slug),
        };
      }
      if (current.length >= activeBucketConfig.limit) return prev;

      const next = { ...prev };
      for (const key of NOTE_BUCKETS) {
        next[key] = prev[key].filter((value) => value !== slug);
      }
      next[activeBucket] = [...next[activeBucket], slug];
      return next;
    });
  }

  function toggleFamily(family: NoteFamily) {
    setPreferences((prev) => {
      if (prev.families.includes(family)) {
        return {
          ...prev,
          families: prev.families.filter((value) => value !== family),
        };
      }
      if (prev.families.length >= PREFERENCE_LIMITS.families) return prev;
      return { ...prev, families: [...prev.families, family] };
    });
  }

  function toggleOccasion(occasion: Occasion) {
    setPreferences((prev) => {
      if (prev.occasions.includes(occasion)) {
        return {
          ...prev,
          occasions: prev.occasions.filter((value) => value !== occasion),
        };
      }
      if (prev.occasions.length >= PREFERENCE_LIMITS.occasions) return prev;
      return { ...prev, occasions: [...prev.occasions, occasion] };
    });
  }

  function resetPreferences() {
    skipNextPersistence.current = true;
    setPreferences(emptyPreferences());
    setRestored(false);
    setStep(0);
    setActiveBucket("loveNotes");
    setQuery("");
    setError(null);
    setResult(null);
    setView("quiz");
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // Nothing to clear.
    }
  }

  function goToStep(next: 0 | 1 | 2) {
    setError(null);
    setStep(next);
    window.scrollTo({ top: 0, behavior: "auto" });
  }

  async function submit() {
    setError(null);

    const parsed = recommendationRequestSchema.safeParse(preferences);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Choose at least one taste preference before matching."
      );
      return;
    }

    setStatus("loading");
    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(preferences),
      });

      const payload: unknown = await response.json();

      if (!response.ok) {
        const message =
          payload &&
          typeof payload === "object" &&
          "error" in payload &&
          typeof (payload as { error: unknown }).error === "string"
            ? (payload as { error: string }).error
            : "Matching failed. Please try again.";
        throw new Error(message);
      }

      setResult(payload as RecommendationResponse);
      setView("results");
      setStatus("idle");
      window.scrollTo({ top: 0, behavior: "smooth" });
    } catch (cause) {
      setStatus("error");
      setError(
        cause instanceof Error
          ? cause.message
          : "Matching failed. Please try again."
      );
    }
  }

  const excludedSummary = result
    ? (
        [
          ["allergies", result.excluded.allergy],
          ["required notes", result.excluded.required],
          ["budget", result.excluded.budget],
          ["audience", result.excluded.audience],
        ] as const
      ).filter(([, count]) => count > 0)
    : [];

  return (
    <main className="relative isolate overflow-hidden">
      <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
        <div
          className="absolute -right-[16%] -top-[35%] h-[70vmin] w-[70vmin] rounded-full blur-3xl"
          style={{
            background:
              "radial-gradient(circle at 50% 50%, rgba(201,185,154,0.13), transparent 68%)",
          }}
        />
      </div>
      <div aria-hidden className="grain-layer z-10" />

      <header className="relative z-20 border-b border-white/[0.06]">
        <div className="mx-auto w-full max-w-[1440px] px-6 py-12 md:px-10 md:py-16">
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55 md:text-[11px]">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            The match quiz
          </p>
          <div className="mt-6 flex flex-col justify-between gap-8 lg:flex-row lg:items-end">
            <h1 className="text-[clamp(2.7rem,6.2vw,5rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
              Find your
              <span className="block text-champagne">match.</span>
            </h1>
            <div className="max-w-sm lg:pb-2">
              <p className="text-[15px] leading-[1.75] text-bone/55">
                A few honest answers about what you like. We rank{" "}
                {options.fragranceCount} curated fragrances and explain every
                result.
              </p>
              <p className="mt-4 text-[10px] uppercase tracking-[0.2em] text-bone/45">
                Saved in this browser only · no account
              </p>
            </div>
          </div>
        </div>
      </header>

      <div className="relative z-20 mx-auto w-full max-w-[1440px] px-6 py-10 md:px-10 md:py-14">
        {view === "results" && result ? (
          <section aria-live="polite">
            <div className="flex flex-col justify-between gap-6 border-b border-white/[0.07] pb-8 lg:flex-row lg:items-end">
              <div>
                <p className="text-[10px] uppercase tracking-[0.3em] text-bone/50">
                  {result.results.length} match
                  {result.results.length === 1 ? "" : "es"} ·{" "}
                  {result.algorithmVersion}
                </p>
                <h2 className="mt-3 text-[clamp(1.9rem,4vw,3.1rem)] font-bold uppercase leading-[0.95] tracking-[-0.03em]">
                  Your shortlist.
                </h2>
                {excludedSummary.length > 0 ? (
                  <p className="mt-3 max-w-2xl text-[12px] leading-relaxed text-bone/55">
                    {result.excluded.total} fragrance
                    {result.excluded.total === 1 ? "" : "s"} removed by hard
                    filters:{" "}
                    {excludedSummary
                      .map(([label, count]) => `${label} (${count})`)
                      .join(", ")}
                    .
                  </p>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => {
                    setView("quiz");
                    goToStep(2);
                  }}
                  className="rounded-full border border-white/15 px-5 py-2.5 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone"
                >
                  Edit preferences
                </button>
                <button
                  type="button"
                  onClick={resetPreferences}
                  className="text-[10px] uppercase tracking-[0.18em] text-bone/45 transition hover:text-bone"
                >
                  Start over
                </button>
              </div>
            </div>

            {result.results.length > 0 ? (
              <div className="mt-10 grid gap-5 md:grid-cols-2 xl:grid-cols-3">
                {result.results.map((match, index) => (
                  <MatchCard
                    key={match.fragrance.id}
                    match={match}
                    index={index}
                  />
                ))}
              </div>
            ) : (
              <div className="mt-10 rounded-2xl border border-white/10 bg-white/[0.025] p-8">
                <h3 className="text-lg font-semibold">No strong matches.</h3>
                <p className="mt-3 max-w-xl text-sm leading-relaxed text-bone/60">
                  {result.excluded.total >= result.totalCandidates
                    ? "Your hard filters removed every fragrance in the catalog. Try raising the budget, dropping a required note, or loosening the audience setting. Allergy exclusions should stay as they are."
                    : "None of the remaining fragrances cleared the relevance bar. Add another loved note, widen a family or season choice, or raise the budget. Allergy exclusions should stay as they are."}
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setView("quiz");
                    goToStep(2);
                  }}
                  className="mt-6 rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink transition hover:bg-bone"
                >
                  Adjust preferences
                </button>
              </div>
            )}

            <p className="mt-10 max-w-3xl border-t border-white/[0.07] pt-5 text-[10px] leading-relaxed text-bone/45">
              Allergy filters only remove fragrances whose listed notes include
              a note you selected. Fragrance note lists are often incomplete,
              and “fragrance” ingredients are not fully disclosed. Never treat a
              match as allergen-free — check the manufacturer’s ingredient list
              and patch-test first.
            </p>
          </section>
        ) : (
          <section>
            {/* Step rail */}
            <ol className="grid gap-3 sm:grid-cols-3">
              {STEPS.map((item, index) => {
                const active = step === index;
                const done = step > index;
                return (
                  <li key={item.number}>
                    <button
                      type="button"
                      onClick={() => goToStep(index as 0 | 1 | 2)}
                      aria-current={active ? "step" : undefined}
                      className={`w-full border-t pt-4 text-left transition ${
                        active
                          ? "border-champagne"
                          : done
                            ? "border-bone/30"
                            : "border-white/10 hover:border-white/25"
                      }`}
                    >
                      <span
                        className={`text-[10px] uppercase tracking-[0.3em] ${
                          active ? "text-champagne" : "text-bone/40"
                        }`}
                      >
                        {item.number}
                      </span>
                      <span
                        className={`ml-3 text-[12px] font-semibold uppercase tracking-[0.12em] ${
                          active ? "text-bone" : "text-bone/55"
                        }`}
                      >
                        {item.title}
                      </span>
                      <span className="mt-2 block text-[11px] leading-relaxed text-bone/45">
                        {item.blurb}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ol>

            {restored && selectedNoteCount + preferences.families.length > 0 ? (
              <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
                <p className="text-[11px] text-bone/55">
                  Preferences restored from this browser.
                </p>
                <button
                  type="button"
                  onClick={resetPreferences}
                  className="text-[10px] uppercase tracking-[0.16em] text-bone/50 transition hover:text-bone"
                >
                  Clear saved answers
                </button>
              </div>
            ) : null}

            <div className="mt-9 rounded-[1.25rem] border border-white/10 bg-white/[0.02] p-5 md:p-8">
              {step === 0 ? (
                <div>
                  <div className="flex flex-wrap gap-2">
                    {BUCKETS.map((bucket) => {
                      const active = bucket.key === activeBucket;
                      const count = preferences[bucket.key].length;
                      return (
                        <button
                          key={bucket.key}
                          type="button"
                          aria-pressed={active}
                          onClick={() => {
                            setActiveBucket(bucket.key);
                            setQuery("");
                          }}
                          className={`rounded-full border px-4 py-2 text-[11px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne ${
                            active
                              ? "border-champagne bg-champagne text-ink"
                              : "border-white/12 text-bone/60 hover:border-bone/35 hover:text-bone"
                          }`}
                        >
                          {bucket.label}
                          <span
                            className={`ml-2 text-[9px] ${
                              active ? "text-ink/60" : "text-bone/40"
                            }`}
                          >
                            {count}/{bucket.limit}
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  <p className="mt-4 text-[12px] leading-relaxed text-bone/55">
                    {activeBucketConfig.hint}{" "}
                    {activeBucket === "allergyNotes"
                      ? "We never claim a fragrance is allergen-free."
                      : null}
                  </p>

                  {preferences[activeBucket].length > 0 ? (
                    <div className="mt-5 flex flex-wrap gap-2">
                      {preferences[activeBucket].map((slug) => {
                        const note = options.notes.find(
                          (option) => option.slug === slug
                        );
                        if (!note) return null;
                        return (
                          <button
                            key={slug}
                            type="button"
                            onClick={() => toggleNote(slug)}
                            className="group flex items-center gap-2 rounded-full border border-champagne/30 bg-champagne/10 px-3 py-1.5 text-[11px] text-champagne transition hover:border-champagne/60"
                            aria-label={`Remove ${note.name} from ${activeBucketConfig.label}`}
                          >
                            {note.name}
                            <CloseIcon />
                          </button>
                        );
                      })}
                    </div>
                  ) : (
                    <p className="mt-5 text-[11px] uppercase tracking-[0.16em] text-bone/35">
                      Nothing here yet.
                    </p>
                  )}

                  <div className="mt-6 border-t border-white/[0.07] pt-5">
                    <label htmlFor="note-search" className="sr-only">
                      Search notes
                    </label>
                    <input
                      id="note-search"
                      type="search"
                      value={query}
                      onChange={(event) => setQuery(event.target.value)}
                      placeholder={`Search ${options.notes.length} notes by name or family`}
                      className="h-11 w-full rounded-full border border-white/10 bg-white/[0.03] px-4 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
                    />

                    {filteredNotes.length > 0 ? (
                      <div className="mt-4 max-h-[19rem] overflow-y-auto rounded-xl border border-white/[0.06]">
                        <ul className="divide-y divide-white/[0.05]">
                          {filteredNotes.map((note) => {
                            const selectedIn = bucketByNote.get(note.slug);
                            const selectedHere =
                              selectedIn === activeBucket;
                            const atLimit =
                              preferences[activeBucket].length >=
                                activeBucketConfig.limit &&
                              !selectedHere;

                            return (
                              <li key={note.slug}>
                                <button
                                  type="button"
                                  onClick={() => toggleNote(note.slug)}
                                  disabled={atLimit}
                                  aria-pressed={selectedHere}
                                  className={`flex w-full items-center justify-between gap-4 px-4 py-2.5 text-left transition disabled:cursor-not-allowed disabled:opacity-35 ${
                                    selectedHere
                                      ? "bg-champagne/10 text-champagne"
                                      : "text-bone/70 hover:bg-white/[0.04] hover:text-bone"
                                  }`}
                                >
                                  <span className="text-[13px]">
                                    {note.name}
                                  </span>
                                  <span className="shrink-0 text-[9px] uppercase tracking-[0.14em] text-bone/35">
                                    {selectedIn
                                      ? BUCKETS.find(
                                          (bucket) =>
                                            bucket.key === selectedIn
                                        )?.label
                                      : note.families.join(" · ")}
                                  </span>
                                </button>
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ) : (
                      <p className="mt-4 text-[12px] text-bone/50">
                        No note matches “{query}”.
                      </p>
                    )}

                    <p className="mt-3 text-[10px] leading-relaxed text-bone/40">
                      A note can only sit in one bucket. Picking it in a new
                      bucket moves it there. Limits keep the scoring focused.
                    </p>
                  </div>
                </div>
              ) : null}

              {step === 1 ? (
                <div className="space-y-8">
                  <fieldset>
                    <legend className="mb-1 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                      Fragrance families
                    </legend>
                    <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                      Optional. Pick up to {PREFERENCE_LIMITS.families}.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {options.families.map((family) => {
                        const active = preferences.families.includes(family);
                        const atLimit =
                          preferences.families.length >=
                            PREFERENCE_LIMITS.families && !active;
                        return (
                          <button
                            key={family}
                            type="button"
                            aria-pressed={active}
                            disabled={atLimit}
                            onClick={() => toggleFamily(family)}
                            className={`rounded-full border px-4 py-2 text-[11px] transition disabled:cursor-not-allowed disabled:opacity-35 ${
                              active
                                ? "border-champagne bg-champagne text-ink"
                                : "border-white/12 text-bone/65 hover:border-bone/35 hover:text-bone"
                            }`}
                          >
                            {family}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="grid gap-8 border-t border-white/[0.07] pt-7 md:grid-cols-2">
                    <PillGroup
                      legend="Season"
                      value={preferences.season}
                      options={SEASON_OPTIONS}
                      onChange={(value) =>
                        setPreferences((prev) => ({
                          ...prev,
                          season: value as SeasonPreference,
                        }))
                      }
                    />
                    <PillGroup
                      legend="Audience"
                      value={preferences.audience}
                      options={AUDIENCE_OPTIONS}
                      onChange={(value) =>
                        setPreferences((prev) => ({
                          ...prev,
                          audience: value as AudiencePreference,
                          strictAudience:
                            value === "any" ? false : prev.strictAudience,
                        }))
                      }
                    />
                  </div>

                  <label
                    className={`flex items-start gap-3 border-t border-white/[0.07] pt-6 text-[12px] leading-relaxed ${
                      preferences.audience === "any"
                        ? "cursor-not-allowed text-bone/35"
                        : "cursor-pointer text-bone/65"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={preferences.strictAudience}
                      disabled={preferences.audience === "any"}
                      onChange={(event) =>
                        setPreferences((prev) => ({
                          ...prev,
                          strictAudience: event.target.checked,
                        }))
                      }
                      className="mt-0.5 h-4 w-4 accent-champagne"
                    />
                    <span>
                      Strict audience: remove fragrances marketed to the
                      opposite audience. Unisex always stays.
                    </span>
                  </label>

                  <div className="grid gap-8 border-t border-white/[0.07] pt-7 md:grid-cols-2">
                    <PillGroup
                      legend="Longevity"
                      value={preferences.longevity}
                      options={LONGEVITY_OPTIONS}
                      onChange={(value) =>
                        setPreferences((prev) => ({
                          ...prev,
                          longevity: value as LongevityPreference,
                        }))
                      }
                    />
                    <PillGroup
                      legend="Projection"
                      value={preferences.sillage}
                      options={SILLAGE_OPTIONS}
                      onChange={(value) =>
                        setPreferences((prev) => ({
                          ...prev,
                          sillage: value as SillagePreference,
                        }))
                      }
                    />
                  </div>
                </div>
              ) : null}

              {step === 2 ? (
                <div className="space-y-8">
                  <fieldset>
                    <legend className="mb-1 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                      Occasions
                    </legend>
                    <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                      Optional. Pick up to {PREFERENCE_LIMITS.occasions}.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      {options.occasions.map((occasion) => {
                        const active =
                          preferences.occasions.includes(occasion);
                        const atLimit =
                          preferences.occasions.length >=
                            PREFERENCE_LIMITS.occasions && !active;
                        return (
                          <button
                            key={occasion}
                            type="button"
                            aria-pressed={active}
                            disabled={atLimit}
                            onClick={() => toggleOccasion(occasion)}
                            className={`rounded-full border px-4 py-2 text-[11px] transition disabled:cursor-not-allowed disabled:opacity-35 ${
                              active
                                ? "border-champagne bg-champagne text-ink"
                                : "border-white/12 text-bone/65 hover:border-bone/35 hover:text-bone"
                            }`}
                          >
                            {occasion}
                          </button>
                        );
                      })}
                    </div>
                  </fieldset>

                  <div className="border-t border-white/[0.07] pt-7">
                    <label
                      htmlFor="budget"
                      className="text-[10px] uppercase tracking-[0.26em] text-bone/55"
                    >
                      Budget (PHP)
                    </label>
                    <p className="mt-1 mb-3 text-[11px] leading-relaxed text-bone/45">
                      Optional, but it is a hard filter: anything above the
                      number is removed.
                    </p>
                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        id="budget"
                        type="number"
                        inputMode="numeric"
                        min={1}
                        max={MAX_BUDGET_PHP}
                        step={100}
                        value={preferences.budgetPhp ?? ""}
                        onChange={(event) => {
                          const value = event.target.value;
                          setPreferences((prev) => ({
                            ...prev,
                            budgetPhp:
                              value === "" ? undefined : Number(value),
                          }));
                        }}
                        placeholder="No limit"
                        className="h-12 w-44 rounded-full border border-white/10 bg-white/[0.03] px-4 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
                      />
                      {BUDGET_PRESETS.map((amount) => (
                        <button
                          key={amount}
                          type="button"
                          onClick={() =>
                            setPreferences((prev) => ({
                              ...prev,
                              budgetPhp: amount,
                            }))
                          }
                          aria-pressed={preferences.budgetPhp === amount}
                          className={`rounded-full border px-3.5 py-2 text-[10px] uppercase tracking-[0.1em] transition ${
                            preferences.budgetPhp === amount
                              ? "border-champagne bg-champagne text-ink"
                              : "border-white/12 text-bone/60 hover:border-bone/35 hover:text-bone"
                          }`}
                        >
                          {formatPrice(amount)}
                        </button>
                      ))}
                      <button
                        type="button"
                        onClick={() =>
                          setPreferences((prev) => ({
                            ...prev,
                            budgetPhp: undefined,
                          }))
                        }
                        aria-pressed={preferences.budgetPhp === undefined}
                        className={`rounded-full border px-3.5 py-2 text-[10px] uppercase tracking-[0.1em] transition ${
                          preferences.budgetPhp === undefined
                            ? "border-champagne bg-champagne text-ink"
                            : "border-white/12 text-bone/60 hover:border-bone/35 hover:text-bone"
                        }`}
                      >
                        No limit
                      </button>
                    </div>
                  </div>

                  <div className="border-t border-white/[0.07] pt-6">
                    <p className="text-[10px] uppercase tracking-[0.24em] text-bone/45">
                      Your answers
                    </p>
                    <p className="mt-2 text-[12px] leading-relaxed text-bone/60">
                      {selectedNoteCount} note
                      {selectedNoteCount === 1 ? "" : "s"} sorted ·{" "}
                      {preferences.families.length} famil
                      {preferences.families.length === 1 ? "y" : "ies"} ·{" "}
                      {preferences.occasions.length} occasion
                      {preferences.occasions.length === 1 ? "" : "s"} ·{" "}
                      {preferences.budgetPhp === undefined
                        ? "no budget cap"
                        : `budget ${formatPrice(preferences.budgetPhp)}`}
                    </p>
                    {preferences.allergyNotes.length > 0 ? (
                      <p className="mt-3 rounded-lg border border-amber-200/15 bg-amber-200/[0.04] px-3 py-2 text-[11px] leading-relaxed text-amber-100/75">
                        {preferences.allergyNotes.length} allergy note
                        {preferences.allergyNotes.length === 1 ? "" : "s"}{" "}
                        will remove any fragrance that lists{" "}
                        {preferences.allergyNotes.length === 1
                          ? "it"
                          : "them"}
                        . Ingredient lists can be incomplete, so this is not a
                        guarantee of safety.
                      </p>
                    ) : null}
                    {!rankable ? (
                      <p className="mt-3 rounded-lg border border-champagne/20 bg-champagne/[0.06] px-3 py-2 text-[11px] leading-relaxed text-champagne/85">
                        Choose at least one note, family, occasion, season, or
                        performance preference so there is something to rank
                        against. Filters alone cannot order the catalog.
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {error ? (
                <p
                  role="alert"
                  className="mt-6 rounded-lg border border-red-300/20 bg-red-300/[0.06] px-4 py-3 text-[12px] leading-relaxed text-red-100/80"
                >
                  {error}
                </p>
              ) : null}

              <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-6">
                <div>
                  {step > 0 ? (
                    <button
                      type="button"
                      onClick={() => goToStep((step - 1) as 0 | 1 | 2)}
                      className="text-[10px] uppercase tracking-[0.18em] text-bone/55 transition hover:text-bone"
                    >
                      ← Back
                    </button>
                  ) : (
                    <span className="text-[10px] uppercase tracking-[0.18em] text-bone/30">
                      Step {step + 1} of 3
                    </span>
                  )}
                </div>

                {step < 2 ? (
                  <button
                    type="button"
                    onClick={() => goToStep((step + 1) as 0 | 1 | 2)}
                    className="rounded-full bg-champagne px-6 py-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink transition hover:bg-bone"
                  >
                    Continue
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={submit}
                    disabled={status === "loading" || !rankable}
                    className="rounded-full bg-champagne px-6 py-2.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink transition hover:bg-bone disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    {status === "loading" ? "Matching…" : "Find my matches"}
                  </button>
                )}
              </div>
            </div>

            <p className="mt-6 text-[10px] leading-relaxed text-bone/40">
              Preferences are stored in this browser with localStorage and sent
              to the recommender only when you submit. No account, no database
              write. Avoid notes lower a score; allergy and must-include notes
              are hard filters.
            </p>
          </section>
        )}
      </div>
    </main>
  );
}
