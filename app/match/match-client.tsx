"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import type { NoteFamily, Occasion } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/config";
import {
  PREFERENCE_LIMITS,
  recommendationRequestSchema,
} from "@/lib/recommendations/input";
import {
  addFeaturedSelection,
  canAddFeaturedSelection,
  collapseFeaturedNoteLabels,
  featuredSelectionState,
  hasNonFeaturedSelection,
  removeFeaturedSelection,
  resolveFeaturedNotes,
  type ResolvedFeaturedNote,
} from "@/lib/recommendations/featured-notes";
import { sanitizePreferences } from "@/lib/recommendations/sanitize";
import {
  clearPreferences,
  savePreferences,
} from "@/lib/recommendations/storage";
import type {
  AudiencePreference,
  LongevityPreference,
  RecommendationMatch,
  RecommendationOptionNote,
  RecommendationOptions,
  RecommendationPreferences,
  RecommendationResponse,
  SeasonPreference,
  SillagePreference,
} from "@/lib/recommendations/types";
import { useStoredPreferences } from "@/lib/recommendations/use-preferences";

/**
 * The single matching flow.
 *
 * This is the beginner-friendly four-step interface from the old `/quiz`, now
 * backed by the canonical `rules-v1` engine in `lib/recommendations`. There is
 * one preference shape, one scorer, one endpoint, and one localStorage key.
 */

type View = "quiz" | "results";
type NoteBucket = "avoidNotes" | "allergyNotes";

const NOTE_BUCKETS = [
  "loveNotes",
  "likeNotes",
  "avoidNotes",
  "allergyNotes",
  "requiredNotes",
] as const;

type AnyNoteBucket = (typeof NOTE_BUCKETS)[number];

const SEASONS: { value: SeasonPreference; label: string }[] = [
  { value: "any", label: "Any season" },
  { value: "warm", label: "Warm weather" },
  { value: "cool", label: "Cool weather" },
];

const AUDIENCES: { value: AudiencePreference; label: string }[] = [
  { value: "any", label: "No preference" },
  { value: "masculine", label: "Masculine" },
  { value: "feminine", label: "Feminine" },
  { value: "unisex", label: "Unisex" },
];

const LONGEVITIES: { value: LongevityPreference; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "moderate", label: "Moderate · 6–8 h" },
  { value: "long", label: "Long · 8–10 h" },
  { value: "very-long", label: "Very long · 10+ h" },
];

const SILLAGES: { value: SillagePreference; label: string }[] = [
  { value: "any", label: "Any" },
  { value: "intimate", label: "Intimate" },
  { value: "moderate", label: "Moderate" },
  { value: "strong", label: "Strong" },
];

const BUDGET_PRESETS = [3000, 5000, 10000, 20000];

const SEASON_LABEL: Record<SeasonPreference, string> = {
  any: "Any season",
  warm: "Warm weather",
  cool: "Cool weather",
};

const FAMILY_HINT =
  "Fresh: citrus, green, clean · Warm/Sweet: vanilla, amber, spice · Floral: flowers · Woody/Musky: wood, skin, resin · Oud: smoky, resinous.";

type Tone = "love" | "avoid" | "allergy";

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

function CheckIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden>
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
    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2.5 2.5l7 7m0-7-7 7"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function SearchIcon() {
  return (
    <svg width="15" height="15" viewBox="0 0 16 16" fill="none" aria-hidden>
      <circle cx="7" cy="7" r="4.6" stroke="currentColor" strokeWidth="1.3" />
      <path
        d="m10.6 10.6 3 3"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" aria-hidden>
      <path
        d="M8 1.6l1.9 4 4.4.6-3.2 3.1.8 4.4L8 11.6l-3.9 2.1.8-4.4L1.7 6.2l4.4-.6L8 1.6z"
        fill={filled ? "currentColor" : "none"}
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinejoin="round"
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

function toneClasses(tone: Tone, active: boolean): string {
  if (!active) {
    return "border-white/15 bg-white/[0.02] text-bone/65 hover:border-white/35 hover:text-bone";
  }
  if (tone === "love") {
    return "border-champagne bg-champagne text-ink";
  }
  if (tone === "allergy") {
    return "border-amber-300 bg-amber-300 text-ink";
  }
  return "border-bone/70 bg-bone/85 text-ink";
}

function Chip({
  children,
  active,
  tone,
  onClick,
  disabled,
}: {
  children: React.ReactNode;
  active: boolean;
  tone: Tone;
  onClick: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`rounded-full border px-4 py-2 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40 ${toneClasses(
        tone,
        active
      )}`}
    >
      {children}
    </button>
  );
}

function FeaturedNoteCards({
  cards,
  selected,
  tone,
  maxSelected,
  onToggle,
}: {
  cards: readonly ResolvedFeaturedNote<RecommendationOptionNote>[];
  selected: readonly string[];
  tone: Tone;
  maxSelected: number;
  onToggle: (card: ResolvedFeaturedNote<RecommendationOptionNote>) => void;
}) {
  const activeClass =
    tone === "love"
      ? "border-champagne/60 bg-champagne/[0.08]"
      : tone === "allergy"
        ? "border-amber-300/50 bg-amber-300/[0.07]"
        : "border-bone/45 bg-bone/[0.07]";

  return (
    <div className="grid gap-3 sm:grid-cols-2">
      {cards.map((card) => {
        const { state, selectedCount, totalCount } = featuredSelectionState(
          card,
          selected
        );
        const complete = state === "complete";
        const active = state !== "none";
        const disabled =
          !complete && !canAddFeaturedSelection(card, selected, maxSelected);

        return (
          <button
            key={card.key}
            type="button"
            aria-pressed={active}
            disabled={disabled}
            onClick={() => onToggle(card)}
            className={`rounded-2xl border p-4 text-left transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40 ${
              active
                ? activeClass
                : "border-white/10 bg-white/[0.02] hover:border-white/30"
            }`}
          >
            <span className="flex items-start justify-between gap-4">
              <span className="min-w-0">
                <span className="block text-sm font-semibold text-bone">
                  {card.label}
                </span>
                <span className="mt-1 block text-[11px] leading-relaxed text-bone/50">
                  {card.description}
                </span>
              </span>
              <span
                className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-[5px] border text-[9px] font-semibold transition ${
                  complete
                    ? "border-champagne bg-champagne text-ink"
                    : state === "partial"
                      ? "border-champagne/70 text-champagne"
                      : "border-white/25 text-transparent"
                }`}
              >
                {complete ? (
                  <CheckIcon />
                ) : state === "partial" ? (
                  `${selectedCount}/${totalCount}`
                ) : (
                  " "
                )}
              </span>
            </span>

            {totalCount > 1 ? (
              <span className="mt-3 block text-[9px] uppercase tracking-[0.14em] text-bone/35">
                {card.notes.map((note) => note.name).join(" · ")}
              </span>
            ) : null}

            {state === "partial" ? (
              <span className="mt-2 block text-[10px] text-champagne/80">
                {selectedCount} of {totalCount} selected · click to add the rest
              </span>
            ) : null}
          </button>
        );
      })}
    </div>
  );
}

function SelectedNoteChips({
  slugs,
  noteBySlug,
  cards,
  tone,
  onRemove,
  onRemoveGroup,
}: {
  slugs: readonly string[];
  noteBySlug: Map<string, RecommendationOptionNote>;
  cards: readonly ResolvedFeaturedNote<RecommendationOptionNote>[];
  tone: Tone;
  onRemove: (slug: string) => void;
  onRemoveGroup: (card: ResolvedFeaturedNote<RecommendationOptionNote>) => void;
}) {
  if (slugs.length === 0) return null;

  const activeClass =
    tone === "love"
      ? "border-champagne/40 bg-champagne/10 text-bone"
      : tone === "allergy"
        ? "border-amber-300/35 bg-amber-300/[0.08] text-bone"
        : "border-bone/30 bg-bone/[0.08] text-bone";

  const featured = cards.flatMap((card) => {
    const { selectedCount, totalCount } = featuredSelectionState(card, slugs);
    if (selectedCount === 0) return [];
    return [{ card, selectedCount, totalCount }];
  });

  const featuredSlugs = new Set(cards.flatMap((card) => card.memberSlugs));
  const otherSlugs = slugs.filter((slug) => !featuredSlugs.has(slug));

  return (
    <div className="mt-4 flex flex-wrap gap-2">
      {featured.map(({ card, selectedCount, totalCount }) => {
        const partial = selectedCount < totalCount;
        return (
          <span
            key={card.key}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${activeClass}`}
          >
            {card.label}
            {partial ? (
              <span className="text-bone/50">
                {selectedCount}/{totalCount}
              </span>
            ) : null}
            <button
              type="button"
              onClick={() => onRemoveGroup(card)}
              aria-label={`Remove ${card.label}${
                partial ? ` (${selectedCount} of ${totalCount} selected)` : ""
              }`}
              className="flex h-5 w-5 items-center justify-center rounded-full text-bone/60 transition hover:bg-white/10 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
            >
              <CloseIcon />
            </button>
          </span>
        );
      })}

      {otherSlugs.map((slug) => {
        const name = noteBySlug.get(slug)?.name ?? slug;
        return (
          <span
            key={slug}
            className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs ${activeClass}`}
          >
            {name}
            <button
              type="button"
              onClick={() => onRemove(slug)}
              aria-label={`Remove ${name}`}
              className="flex h-5 w-5 items-center justify-center rounded-full text-bone/60 transition hover:bg-white/10 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
            >
              <CloseIcon />
            </button>
          </span>
        );
      })}
    </div>
  );
}

function NotePicker({
  notes,
  selected,
  tone,
  query,
  onQueryChange,
  onToggle,
  maxSelected,
  idPrefix,
}: {
  notes: readonly RecommendationOptionNote[];
  selected: readonly string[];
  tone: Tone;
  query: string;
  onQueryChange: (value: string) => void;
  onToggle: (slug: string) => void;
  maxSelected: number;
  idPrefix: string;
}) {
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return notes;
    return notes.filter(
      (note) =>
        note.name.toLowerCase().includes(needle) ||
        note.slug.includes(needle) ||
        note.families.some((family) =>
          family.toLowerCase().includes(needle)
        ) ||
        note.aliases.some((alias) => alias.toLowerCase().includes(needle))
    );
  }, [notes, query]);

  const atLimit = selected.length >= maxSelected;
  const searchId = `${idPrefix}-note-search`;
  const listId = `${idPrefix}-note-list`;

  return (
    <div>
      <div className="relative">
        <label htmlFor={searchId} className="sr-only">
          Search notes
        </label>
        <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-bone/40">
          <SearchIcon />
        </span>
        <input
          id={searchId}
          type="search"
          value={query}
          onChange={(event) => onQueryChange(event.target.value)}
          placeholder="Search notes, families, or aliases…"
          aria-controls={listId}
          className="h-11 w-full rounded-full border border-white/10 bg-white/[0.03] pl-11 pr-4 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
        />
      </div>

      <div className="mt-2 flex items-center justify-between gap-4 text-[10px] uppercase tracking-[0.18em] text-bone/45">
        <span aria-live="polite">
          {filtered.length} {filtered.length === 1 ? "note" : "notes"}
        </span>
        <span>
          {selected.length}/{maxSelected} selected
        </span>
      </div>

      <div
        id={listId}
        className="mt-2 max-h-64 overflow-y-auto rounded-xl border border-white/10 bg-white/[0.02] p-2"
      >
        {filtered.length === 0 ? (
          <p className="px-3 py-6 text-center text-xs text-bone/50">
            No notes match that search.
          </p>
        ) : (
          <ul className="grid gap-1 sm:grid-cols-2">
            {filtered.map((note) => {
              const checked = selected.includes(note.slug);
              const disabled = !checked && atLimit;

              return (
                <li key={note.slug}>
                  <label
                    className={`group flex cursor-pointer items-start gap-3 rounded-lg px-3 py-2 text-xs transition hover:bg-white/[0.04] ${
                      disabled
                        ? "cursor-not-allowed opacity-40"
                        : "text-bone/70 hover:text-bone"
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={disabled}
                      onChange={() => onToggle(note.slug)}
                      className="peer sr-only"
                    />
                    <span
                      className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-champagne ${
                        checked
                          ? toneClasses(tone, true)
                          : "border-white/25 group-hover:border-white/45"
                      }`}
                    >
                      {checked ? <CheckIcon /> : null}
                    </span>
                    <span className="min-w-0">
                      <span className="block font-medium text-bone/90">
                        {note.name}
                      </span>
                      <span className="mt-0.5 block text-[10px] leading-relaxed text-bone/40">
                        {note.families.join(" · ")}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}

function MustHavePicker({
  candidates,
  noteBySlug,
  selected,
  onToggle,
}: {
  candidates: readonly string[];
  noteBySlug: Map<string, RecommendationOptionNote>;
  selected: readonly string[];
  onToggle: (slug: string) => void;
}) {
  if (candidates.length === 0) {
    return (
      <p className="text-[11px] leading-relaxed text-bone/45">
        Pick a loved note or two first. Notes you star here become hard filters
        and move out of the loved bucket.
      </p>
    );
  }

  const atLimit =
    selected.length >= PREFERENCE_LIMITS.requiredNotes;

  return (
    <div>
      <p className="text-[11px] leading-relaxed text-bone/50">
        Optional. Star up to {PREFERENCE_LIMITS.requiredNotes} notes and every
        match must contain them. This is a hard filter, and a required note is
        no longer counted as a loved note.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {candidates.map((slug) => {
          const active = selected.includes(slug);
          const disabled = !active && atLimit;
          return (
            <button
              key={slug}
              type="button"
              onClick={() => onToggle(slug)}
              disabled={disabled}
              aria-pressed={active}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40 ${
                active
                  ? "border-champagne bg-champagne text-ink"
                  : "border-white/15 text-bone/65 hover:border-white/35 hover:text-bone"
              }`}
            >
              <StarIcon filled={active} />
              {noteBySlug.get(slug)?.name ?? slug}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function PillGroup<T extends string>({
  legend,
  value,
  options,
  onChange,
}: {
  legend: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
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
              className={`rounded-full border px-4 py-2 text-[11px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne ${
                active
                  ? "border-champagne bg-champagne text-ink"
                  : "border-white/12 text-bone/65 hover:border-bone/35 hover:text-bone"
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

function SummaryPills({
  preferences,
  noteBySlug,
}: {
  preferences: RecommendationPreferences;
  noteBySlug: Map<string, RecommendationOptionNote>;
}) {
  const loved = collapseFeaturedNoteLabels(
    preferences.loveNotes.map((slug) => ({
      slug,
      name: noteBySlug.get(slug)?.name ?? slug,
    }))
  ).map((note) => note.label);

  const pills: { label: string; tone: "love" | "must" | "avoid" | "allergy" | "meta" }[] = [
    ...preferences.families.map((family) => ({
      label: family,
      tone: "love" as const,
    })),
    ...loved.map((label) => ({ label, tone: "love" as const })),
    ...preferences.requiredNotes.map((slug) => ({
      label: `Must: ${noteBySlug.get(slug)?.name ?? slug}`,
      tone: "must" as const,
    })),
  ];

  if (preferences.occasions.length > 0) {
    pills.push({ label: preferences.occasions.join(" · "), tone: "meta" });
  }
  pills.push({ label: SEASON_LABEL[preferences.season], tone: "meta" });
  pills.push({
    label:
      preferences.budgetPhp === undefined
        ? "No budget limit"
        : `Up to ${formatPrice(preferences.budgetPhp)}`,
    tone: "meta",
  });
  pills.push({
    label:
      AUDIENCES.find((option) => option.value === preferences.audience)
        ?.label ?? preferences.audience,
    tone: "meta",
  });
  if (preferences.avoidNotes.length > 0) {
    pills.push({
      label: `${preferences.avoidNotes.length} dislike${
        preferences.avoidNotes.length === 1 ? "" : "s"
      }`,
      tone: "avoid",
    });
  }
  if (preferences.allergyNotes.length > 0) {
    pills.push({
      label: `${preferences.allergyNotes.length} allerg${
        preferences.allergyNotes.length === 1 ? "y" : "ies"
      }`,
      tone: "allergy",
    });
  }

  const toneClass = (tone: (typeof pills)[number]["tone"]) => {
    if (tone === "love") {
      return "border-champagne/30 bg-champagne/10 text-champagne";
    }
    if (tone === "must") {
      return "border-champagne bg-champagne text-ink";
    }
    if (tone === "allergy") {
      return "border-amber-300/50 bg-amber-300/10 text-amber-200";
    }
    if (tone === "avoid") {
      return "border-bone/25 bg-bone/[0.06] text-bone/60";
    }
    return "border-white/10 bg-white/[0.02] text-bone/60";
  };

  return (
    <div className="flex flex-wrap gap-2">
      {pills.map((pill, index) => (
        <span
          key={`${pill.tone}-${index}`}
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
  match,
  rank,
}: {
  match: RecommendationMatch;
  rank: number;
}) {
  const { fragrance } = match;

  return (
    <article className="relative flex flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition hover:border-champagne/30 md:p-6">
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
              {fragrance.brand}
            </p>
            <h3 className="mt-1 text-[1.35rem] font-semibold leading-[1.1] tracking-[-0.01em]">
              <Link
                href={`/scent/${fragrance.slug}`}
                className="transition hover:text-champagne"
              >
                {fragrance.name}
              </Link>
            </h3>
            <p className="mt-1 text-[11px] text-bone/45">
              {fragrance.concentration} · {fragrance.audience}
            </p>
          </div>
        </div>

        <div className="text-right">
          <p className="text-[1.6rem] font-semibold leading-none text-champagne">
            {match.matchPercent}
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
        aria-label={`${match.matchPercent}% match`}
      >
        <span
          className="block h-full rounded-full bg-champagne"
          style={{ width: `${match.matchPercent}%` }}
        />
      </div>

      <div className="relative mt-4 flex flex-wrap gap-2">
        {fragrance.occasions.map((occasion) => (
          <span
            key={occasion}
            className="rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-bone/55"
          >
            {occasion}
          </span>
        ))}
        {fragrance.families.map((family) => (
          <span
            key={family.name}
            className="rounded-full border border-champagne/20 bg-champagne/[0.05] px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-champagne/80"
          >
            {family.name}
          </span>
        ))}
      </div>

      <p className="relative mt-3 text-[10px] uppercase tracking-[0.16em] text-bone/40">
        {fragrance.season} · {fragrance.longevity} · {fragrance.sillage}
      </p>

      {match.matchedNotes.length > 0 ? (
        <div className="relative mt-4">
          <p className="text-[9px] uppercase tracking-[0.22em] text-bone/40">
            Matched notes
          </p>
          <div className="mt-1.5 flex flex-wrap gap-1.5">
            {match.matchedNotes.slice(0, 8).map((note) => (
              <span
                key={note.slug}
                className={`rounded-full border px-2.5 py-1 text-[10px] ${
                  note.kind === "required"
                    ? "border-bone/30 text-bone/85"
                    : note.kind === "love"
                      ? "border-champagne/35 bg-champagne/10 text-champagne"
                      : "border-white/10 text-bone/55"
                }`}
              >
                {note.name}
              </span>
            ))}
          </div>
        </div>
      ) : null}

      {match.avoidedNotes.length > 0 ? (
        <p className="relative mt-3 rounded-lg border border-amber-200/15 bg-amber-200/[0.04] px-3 py-2 text-[11px] leading-relaxed text-amber-100/70">
          Includes{" "}
          {match.avoidedNotes.map((note) => note.name).join(", ")}, which you
          chose to avoid — ranked lower for it.
        </p>
      ) : null}

      <ul className="relative mt-4 space-y-1.5 text-xs leading-relaxed text-bone/60">
        {match.reasons.slice(0, 5).map((reason) => (
          <li key={reason} className="flex gap-2">
            <span
              aria-hidden
              className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-champagne/70"
            />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      <div className="relative mt-auto flex flex-wrap items-end justify-between gap-4 border-t border-white/[0.07] pt-4">
        <div>
          <p className="text-[9px] uppercase tracking-[0.22em] text-bone/40">
            Indicative price
          </p>
          <p className="mt-1 text-lg font-semibold text-bone">
            {formatPrice(fragrance.pricePhp)}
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

function isRecommendationResponse(
  value: unknown
): value is RecommendationResponse {
  if (typeof value !== "object" || value === null) return false;
  const payload = value as Record<string, unknown>;
  return (
    typeof payload.algorithmVersion === "string" &&
    Array.isArray(payload.results) &&
    typeof payload.totalCandidates === "number" &&
    typeof payload.excluded === "object" &&
    payload.excluded !== null
  );
}

export function MatchClient({ options }: { options: RecommendationOptions }) {
  const saved = useStoredPreferences();

  if (saved === undefined) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
        <div aria-busy="true" aria-label="Loading match">
          <div className="h-3 w-24 rounded bg-white/10" />
          <div className="mt-6 h-12 w-2/3 rounded bg-white/10" />
          <div className="mt-10 h-72 rounded-3xl border border-white/10 bg-white/[0.02]" />
        </div>
      </main>
    );
  }

  const restored = saved === null ? null : sanitizePreferences(saved, options);

  return (
    <MatchForm
      options={options}
      initialPreferences={restored ?? emptyPreferences()}
      restored={restored !== null}
    />
  );
}

function MatchForm({
  options,
  initialPreferences,
  restored,
}: {
  options: RecommendationOptions;
  initialPreferences: RecommendationPreferences;
  restored: boolean;
}) {
  const [preferences, setPreferences] =
    useState<RecommendationPreferences>(initialPreferences);
  const [step, setStep] = useState(0);
  const [view, setView] = useState<View>("quiz");
  const [result, setResult] = useState<RecommendationResponse | null>(null);
  const [status, setStatus] = useState<"idle" | "loading">("idle");
  const [error, setError] = useState<string | null>(null);
  const [showRestored, setShowRestored] = useState(restored);
  const [showAllLove, setShowAllLove] = useState(() =>
    hasNonFeaturedSelection(
      resolveFeaturedNotes(options.notes),
      initialPreferences.loveNotes
    )
  );
  const [showAllAvoid, setShowAllAvoid] = useState(() =>
    hasNonFeaturedSelection(
      resolveFeaturedNotes(options.notes),
      initialPreferences.avoidNotes
    )
  );
  const [showAllAllergy, setShowAllAllergy] = useState(() =>
    hasNonFeaturedSelection(
      resolveFeaturedNotes(options.notes),
      initialPreferences.allergyNotes
    )
  );
  const [showMustHave, setShowMustHave] = useState(
    initialPreferences.requiredNotes.length > 0
  );
  const [showPerformance, setShowPerformance] = useState(
    initialPreferences.longevity !== "any" ||
      initialPreferences.sillage !== "any"
  );
  const [avoidBucket, setAvoidBucket] = useState<NoteBucket>("avoidNotes");
  const [loveQuery, setLoveQuery] = useState("");
  const [avoidQuery, setAvoidQuery] = useState("");
  const [allergyQuery, setAllergyQuery] = useState("");
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef(step);

  const noteBySlug = useMemo(
    () => new Map(options.notes.map((note) => [note.slug, note])),
    [options.notes]
  );

  const featuredCards = useMemo(
    () => resolveFeaturedNotes(options.notes),
    [options.notes]
  );

  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  const update = (patch: Partial<RecommendationPreferences>) =>
    setPreferences((current) => ({ ...current, ...patch }));

  /**
   * A note lives in at most one bucket. Adding it anywhere removes it from the
   * others, which the request schema requires.
   */
  const toggleNote = (bucket: AnyNoteBucket, slug: string) => {
    setPreferences((current) => {
      const list = current[bucket];
      if (list.includes(slug)) {
        // Un-starring a must-include returns it to the loved set when there is
        // room, because required notes are their own bucket in the canonical
        // contract.
        const returnToLove =
          bucket === "requiredNotes" &&
          !current.loveNotes.includes(slug) &&
          current.loveNotes.length < PREFERENCE_LIMITS.loveNotes;

        return {
          ...current,
          [bucket]: list.filter((value) => value !== slug),
          ...(bucket === "loveNotes"
            ? {
                requiredNotes: current.requiredNotes.filter(
                  (value) => value !== slug
                ),
              }
            : {}),
          ...(returnToLove
            ? { loveNotes: [...current.loveNotes, slug] }
            : {}),
        };
      }

      const limit =
        bucket === "loveNotes"
          ? PREFERENCE_LIMITS.loveNotes
          : bucket === "likeNotes"
            ? PREFERENCE_LIMITS.likeNotes
            : bucket === "avoidNotes"
              ? PREFERENCE_LIMITS.avoidNotes
              : bucket === "allergyNotes"
                ? PREFERENCE_LIMITS.allergyNotes
                : PREFERENCE_LIMITS.requiredNotes;

      if (list.length >= limit) return current;

      const next = { ...current };
      for (const key of NOTE_BUCKETS) {
        next[key] = current[key].filter((value) => value !== slug);
      }
      next[bucket] = [...next[bucket], slug];
      return next;
    });
  };

  const toggleFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      if (current.families.includes(family)) {
        return {
          ...current,
          families: current.families.filter((value) => value !== family),
        };
      }
      if (current.families.length >= PREFERENCE_LIMITS.families) return current;
      return { ...current, families: [...current.families, family] };
    });
  };

  const toggleOccasion = (occasion: Occasion) => {
    setPreferences((current) => {
      if (current.occasions.includes(occasion)) {
        return {
          ...current,
          occasions: current.occasions.filter((value) => value !== occasion),
        };
      }
      if (current.occasions.length >= PREFERENCE_LIMITS.occasions) {
        return current;
      }
      return { ...current, occasions: [...current.occasions, occasion] };
    });
  };

  const toggleFeatured = (
    bucket: AnyNoteBucket,
    card: ResolvedFeaturedNote<RecommendationOptionNote>
  ) => {
    setPreferences((current) => {
      const { state } = featuredSelectionState(card, current[bucket]);

      if (state === "complete") {
        const next = removeFeaturedSelection(card, current[bucket]);
        return {
          ...current,
          [bucket]: next,
          ...(bucket === "loveNotes"
            ? {
                requiredNotes: current.requiredNotes.filter((slug) =>
                  next.includes(slug)
                ),
              }
            : {}),
        };
      }

      const limit =
        bucket === "avoidNotes"
          ? PREFERENCE_LIMITS.avoidNotes
          : bucket === "allergyNotes"
            ? PREFERENCE_LIMITS.allergyNotes
            : PREFERENCE_LIMITS.loveNotes;

      if (!canAddFeaturedSelection(card, current[bucket], limit)) {
        return current;
      }

      const next = addFeaturedSelection(card, current[bucket]);
      const members = new Set(card.memberSlugs);
      const updated = { ...current };
      for (const key of NOTE_BUCKETS) {
        updated[key] = current[key].filter((slug) => !members.has(slug));
      }
      updated[bucket] = next;
      return updated;
    });
  };

  const reset = () => {
    clearPreferences();
    setPreferences(emptyPreferences());
    setStep(0);
    setView("quiz");
    setResult(null);
    setStatus("idle");
    setError(null);
    setShowRestored(false);
    setShowAllLove(false);
    setShowAllAvoid(false);
    setShowAllAllergy(false);
    setShowMustHave(false);
    setShowPerformance(false);
    setAvoidBucket("avoidNotes");
    setLoveQuery("");
    setAvoidQuery("");
    setAllergyQuery("");
  };

  const canContinue = step !== 0 || hasTastePreference(preferences);
  const isLast = step === 3;

  const goNext = () => {
    if (!canContinue) return;
    setStep((current) => Math.min(3, current + 1));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const goBack = () => {
    setStep((current) => Math.max(0, current - 1));
    window.scrollTo({ top: 0, behavior: "auto" });
  };

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!isLast) {
      goNext();
      return;
    }

    const parsed = recommendationRequestSchema.safeParse(preferences);
    if (!parsed.success) {
      setError(
        parsed.error.issues[0]?.message ??
          "Choose at least one taste preference before matching."
      );
      return;
    }

    // Storage is a convenience here, not a requirement: results render on this
    // page even when the browser blocks localStorage.
    savePreferences(parsed.data);

    setStatus("loading");
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 15_000);

    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        cache: "no-store",
        signal: controller.signal,
      });

      const payload: unknown = await response.json().catch(() => null);

      if (!response.ok) {
        if (response.status === 422) {
          setError(
            "Some selected notes are no longer in the catalog. Review your answers and try again."
          );
          setStep(0);
        } else if (response.status === 429) {
          setError("Too many requests. Wait a moment, then try again.");
        } else if (response.status === 413) {
          setError("That preference payload was too large.");
        } else {
          setError("We couldn't build your matches right now.");
        }
        return;
      }

      if (!isRecommendationResponse(payload)) {
        setError("We received an unexpected response. Try again.");
        return;
      }

      setResult(payload);
      setView("results");
      window.scrollTo({ top: 0, behavior: "auto" });
    } catch (cause) {
      const aborted =
        cause instanceof Error && cause.name === "AbortError";
      setError(
        aborted
          ? "That took too long. Check your connection and try again."
          : "We couldn't reach the matching service. Try again."
      );
    } finally {
      window.clearTimeout(timeout);
      setStatus("idle");
    }
  };

  if (options.notes.length === 0) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
        <p className="text-[10px] uppercase tracking-[0.36em] text-bone/55">
          The match
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
          The catalog is
          <span className="block text-champagne">not available.</span>
        </h1>
        <p className="mt-6 max-w-lg text-sm leading-relaxed text-bone/55">
          Matching needs a seeded catalog. You can still browse the finder.
        </p>
        <Link
          href="/finder"
          className="mt-8 inline-flex rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone"
        >
          Open the finder
        </Link>
      </main>
    );
  }

  if (view === "results" && result) {
    return (
      <ResultsView
        result={result}
        preferences={preferences}
        noteBySlug={noteBySlug}
        onEdit={() => {
          setView("quiz");
          setStep(0);
          window.scrollTo({ top: 0, behavior: "auto" });
        }}
        onReset={reset}
      />
    );
  }

  const budgetValue = preferences.budgetPhp ?? options.priceMax;
  const noLimit = preferences.budgetPhp === undefined;
  const budgetMin = Math.max(1, options.priceMin);
  const budgetMax = Math.max(budgetMin, options.priceMax);
  const activeAvoidConfig =
    avoidBucket === "avoidNotes"
      ? {
          label: "Dislike",
          max: PREFERENCE_LIMITS.avoidNotes,
          query: avoidQuery,
          setQuery: setAvoidQuery,
          showAll: showAllAvoid,
          setShowAll: setShowAllAvoid,
          tone: "avoid" as Tone,
          explanation:
            "Dislikes lower a scent’s score. They never remove it.",
        }
      : {
          label: "Allergy",
          max: PREFERENCE_LIMITS.allergyNotes,
          query: allergyQuery,
          setQuery: setAllergyQuery,
          showAll: showAllAllergy,
          setShowAll: setShowAllAllergy,
          tone: "allergy" as Tone,
          explanation:
            "Allergies are hard exclusions: any fragrance listing one of these notes is removed. Note lists can be incomplete, so this is never a guarantee of safety.",
        };

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
      <header>
        <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
          <span aria-hidden className="h-px w-10 bg-bone/30" />
          The match
        </p>
        <h1 className="mt-6 text-[clamp(2.5rem,6vw,4.2rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
          Tell us your
          <span className="block text-champagne">taste.</span>
        </h1>
        <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
          Four short questions. Loved notes shape the ranking, dislikes lower a
          score, and allergies and must-includes are hard filters. Every match
          explains itself.
        </p>
      </header>

      <div className="mt-10">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
            Step {step + 1} of 4
          </p>
          <button
            type="button"
            onClick={reset}
            className="text-[10px] uppercase tracking-[0.2em] text-bone/45 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
          >
            Start over
          </button>
        </div>
        <div className="mt-3 flex gap-1.5" aria-hidden>
          {[0, 1, 2, 3].map((index) => (
            <span
              key={index}
              className={`h-1 flex-1 rounded-full transition ${
                index <= step ? "bg-champagne" : "bg-white/10"
              }`}
            />
          ))}
        </div>
      </div>

      {showRestored ? (
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
          <p className="text-[11px] text-bone/55">
            Answers restored from this browser.
          </p>
          <button
            type="button"
            onClick={() => {
              setShowRestored(false);
              reset();
            }}
            className="text-[10px] uppercase tracking-[0.16em] text-bone/50 transition hover:text-bone"
          >
            Clear saved answers
          </button>
        </div>
      ) : null}

      <form
        onSubmit={submit}
        className="mt-6 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
      >
        {step === 0 ? (
          <section aria-labelledby="step-love">
            <h2
              id="step-love"
              ref={headingRef}
              tabIndex={-1}
              className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold uppercase leading-none tracking-[-0.03em] focus:outline-none"
            >
              What you love
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              New to fragrance? Start with five everyday directions. These are
              soft signals: they raise a scent in the ranking.
            </p>

            <fieldset className="mt-7">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Everyday notes
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                Pick as many as you like. You can choose up to{" "}
                {PREFERENCE_LIMITS.loveNotes} notes in total.
              </p>
              <FeaturedNoteCards
                cards={featuredCards}
                selected={preferences.loveNotes}
                tone="love"
                maxSelected={PREFERENCE_LIMITS.loveNotes}
                onToggle={(card) => toggleFeatured("loveNotes", card)}
              />
            </fieldset>

            <SelectedNoteChips
              slugs={preferences.loveNotes}
              noteBySlug={noteBySlug}
              cards={featuredCards}
              tone="love"
              onRemove={(slug) => toggleNote("loveNotes", slug)}
              onRemoveGroup={(card) => toggleFeatured("loveNotes", card)}
            />

            <fieldset className="mt-7 border-t border-white/[0.07] pt-6">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Or pick a broader family
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                {FAMILY_HINT}
              </p>
              <div className="flex flex-wrap gap-2">
                {options.families.map((family) => (
                  <Chip
                    key={family}
                    tone="love"
                    active={preferences.families.includes(family)}
                    onClick={() => toggleFamily(family)}
                  >
                    {family}
                  </Chip>
                ))}
              </div>
            </fieldset>

            <div className="mt-7 border-t border-white/[0.07] pt-6">
              <button
                type="button"
                aria-expanded={showAllLove}
                aria-controls="love-note-panel"
                onClick={() => setShowAllLove((current) => !current)}
                className="inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-bone/60 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                {showAllLove
                  ? "Hide the full note list"
                  : `Browse all ${options.notes.length} notes`}
                <span aria-hidden className="text-sm leading-none">
                  {showAllLove ? "\u2212" : "+"}
                </span>
              </button>

              {showAllLove ? (
                <div id="love-note-panel" className="mt-4">
                  <NotePicker
                    notes={options.notes}
                    selected={preferences.loveNotes}
                    tone="love"
                    query={loveQuery}
                    onQueryChange={setLoveQuery}
                    onToggle={(slug) => toggleNote("loveNotes", slug)}
                    maxSelected={PREFERENCE_LIMITS.loveNotes}
                    idPrefix="love"
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Looking for something specific? Open the full list.
                </p>
              )}
            </div>

            <div className="mt-6 border-t border-white/[0.07] pt-6">
              <button
                type="button"
                aria-expanded={showMustHave}
                aria-controls="must-have-panel"
                onClick={() => setShowMustHave((current) => !current)}
                className="inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-bone/60 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                Advanced · must-include
                {preferences.requiredNotes.length > 0 ? (
                  <span className="text-champagne">
                    {preferences.requiredNotes.length}/
                    {PREFERENCE_LIMITS.requiredNotes}
                  </span>
                ) : null}
                <span aria-hidden className="text-sm leading-none">
                  {showMustHave ? "\u2212" : "+"}
                </span>
              </button>

              {showMustHave ? (
                <div id="must-have-panel" className="mt-4">
                  <MustHavePicker
                    candidates={[
                      ...new Set([
                        ...preferences.loveNotes,
                        ...preferences.requiredNotes,
                      ]),
                    ]}
                    noteBySlug={noteBySlug}
                    selected={preferences.requiredNotes}
                    onToggle={(slug) => toggleNote("requiredNotes", slug)}
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Optional. Require up to {PREFERENCE_LIMITS.requiredNotes}{" "}
                  notes. This is a hard filter.
                </p>
              )}
            </div>
          </section>
        ) : null}

        {step === 1 ? (
          <section aria-labelledby="step-avoid">
            <h2
              id="step-avoid"
              ref={headingRef}
              tabIndex={-1}
              className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold uppercase leading-none tracking-[-0.03em] focus:outline-none"
            >
              What to keep away
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              Separate taste from safety. Dislikes only lower a score; allergies
              remove a fragrance entirely.
            </p>

            <div className="mt-6 flex flex-wrap gap-2">
              <button
                type="button"
                aria-pressed={avoidBucket === "avoidNotes"}
                onClick={() => setAvoidBucket("avoidNotes")}
                className={`rounded-full border px-4 py-2 text-xs transition ${
                  avoidBucket === "avoidNotes"
                    ? "border-bone/70 bg-bone/85 text-ink"
                    : "border-white/15 text-bone/65 hover:border-white/35 hover:text-bone"
                }`}
              >
                Dislike
                <span className="ml-2 text-[9px] uppercase tracking-[0.14em] opacity-60">
                  ranks lower
                </span>
              </button>
              <button
                type="button"
                aria-pressed={avoidBucket === "allergyNotes"}
                onClick={() => setAvoidBucket("allergyNotes")}
                className={`rounded-full border px-4 py-2 text-xs transition ${
                  avoidBucket === "allergyNotes"
                    ? "border-amber-300 bg-amber-300 text-ink"
                    : "border-white/15 text-bone/65 hover:border-white/35 hover:text-bone"
                }`}
              >
                Allergy
                <span className="ml-2 text-[9px] uppercase tracking-[0.14em] opacity-60">
                  removed
                </span>
              </button>
            </div>

            <p className="mt-3 text-[11px] leading-relaxed text-bone/50">
              {activeAvoidConfig.explanation}
            </p>

            <fieldset className="mt-7">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Everyday notes
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                Optional. You can select up to {activeAvoidConfig.max} notes.
              </p>
              <FeaturedNoteCards
                cards={featuredCards}
                selected={preferences[avoidBucket]}
                tone={activeAvoidConfig.tone}
                maxSelected={activeAvoidConfig.max}
                onToggle={(card) => toggleFeatured(avoidBucket, card)}
              />
            </fieldset>

            <SelectedNoteChips
              slugs={preferences[avoidBucket]}
              noteBySlug={noteBySlug}
              cards={featuredCards}
              tone={activeAvoidConfig.tone}
              onRemove={(slug) => toggleNote(avoidBucket, slug)}
              onRemoveGroup={(card) => toggleFeatured(avoidBucket, card)}
            />

            <div className="mt-7 border-t border-white/[0.07] pt-6">
              <button
                type="button"
                aria-expanded={activeAvoidConfig.showAll}
                aria-controls="avoid-note-panel"
                onClick={() =>
                  activeAvoidConfig.setShowAll((current) => !current)
                }
                className="inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-bone/60 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                {activeAvoidConfig.showAll
                  ? "Hide the full note list"
                  : `Browse all ${options.notes.length} notes`}
                <span aria-hidden className="text-sm leading-none">
                  {activeAvoidConfig.showAll ? "\u2212" : "+"}
                </span>
              </button>

              {activeAvoidConfig.showAll ? (
                <div id="avoid-note-panel" className="mt-4">
                  <NotePicker
                    notes={options.notes}
                    selected={preferences[avoidBucket]}
                    tone={activeAvoidConfig.tone}
                    query={activeAvoidConfig.query}
                    onQueryChange={activeAvoidConfig.setQuery}
                    onToggle={(slug) => toggleNote(avoidBucket, slug)}
                    maxSelected={activeAvoidConfig.max}
                    idPrefix="avoid"
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Looking for something specific? Open the full list.
                </p>
              )}
            </div>

            {preferences.allergyNotes.length > 0 ? (
              <p className="mt-6 rounded-xl border border-amber-300/25 bg-amber-300/[0.06] px-4 py-3 text-[11px] leading-relaxed text-amber-100/80">
                {preferences.allergyNotes.length} allergy note
                {preferences.allergyNotes.length === 1 ? "" : "s"} will remove
                any fragrance that lists{" "}
                {preferences.allergyNotes.length === 1 ? "it" : "them"}.
                Ingredient lists can be incomplete, so this is not a guarantee
                of safety.
              </p>
            ) : null}
          </section>
        ) : null}

        {step === 2 ? (
          <section aria-labelledby="step-when">
            <h2
              id="step-when"
              ref={headingRef}
              tabIndex={-1}
              className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold uppercase leading-none tracking-[-0.03em] focus:outline-none"
            >
              When you&apos;ll wear it
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              Occasion and season are soft signals. They break ties between
              scents that already fit your taste.
            </p>

            <fieldset className="mt-7">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Occasions
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                Optional. Pick up to {PREFERENCE_LIMITS.occasions}.
              </p>
              <div className="flex flex-wrap gap-2">
                {options.occasions.map((occasion) => {
                  const active = preferences.occasions.includes(occasion);
                  const atLimit =
                    preferences.occasions.length >=
                      PREFERENCE_LIMITS.occasions && !active;
                  return (
                    <Chip
                      key={occasion}
                      tone="love"
                      active={active}
                      disabled={atLimit}
                      onClick={() => toggleOccasion(occasion)}
                    >
                      {occasion}
                    </Chip>
                  );
                })}
              </div>
            </fieldset>

            <div className="mt-7 border-t border-white/[0.07] pt-6">
              <PillGroup
                legend="Season"
                value={preferences.season}
                options={SEASONS}
                onChange={(season) => update({ season })}
              />
            </div>

            <div className="mt-7 border-t border-white/[0.07] pt-6">
              <button
                type="button"
                aria-expanded={showPerformance}
                aria-controls="performance-panel"
                onClick={() => setShowPerformance((current) => !current)}
                className="inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-bone/60 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                Advanced · how it wears
                <span aria-hidden className="text-sm leading-none">
                  {showPerformance ? "\u2212" : "+"}
                </span>
              </button>

              {showPerformance ? (
                <div
                  id="performance-panel"
                  className="mt-5 grid gap-8 sm:grid-cols-2"
                >
                  <PillGroup
                    legend="Longevity"
                    value={preferences.longevity}
                    options={LONGEVITIES}
                    onChange={(longevity) => update({ longevity })}
                  />
                  <PillGroup
                    legend="Projection"
                    value={preferences.sillage}
                    options={SILLAGES}
                    onChange={(sillage) => update({ sillage })}
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Optional. Tell us how long it should last and how far it should
                  carry.
                </p>
              )}
            </div>
          </section>
        ) : null}

        {step === 3 ? (
          <section aria-labelledby="step-budget">
            <h2
              id="step-budget"
              ref={headingRef}
              tabIndex={-1}
              className="text-[clamp(1.6rem,3vw,2.2rem)] font-bold uppercase leading-none tracking-[-0.03em] focus:outline-none"
            >
              Budget and profile
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              The budget is a hard maximum against the listed bottle price.
              Audience is a soft preference unless you make it strict.
            </p>

            <div className="mt-7 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-3">
                <h3 className="text-[10px] uppercase tracking-[0.26em] text-bone/55">
                  Budget ceiling
                </h3>
                <span className="text-sm font-semibold text-champagne">
                  {noLimit ? "No limit" : formatPrice(budgetValue)}
                </span>
              </div>

              <label className="mt-4 flex cursor-pointer items-center gap-3 text-xs text-bone/65">
                <input
                  type="checkbox"
                  checked={noLimit}
                  onChange={(event) =>
                    update({
                      budgetPhp: event.target.checked ? undefined : budgetMax,
                    })
                  }
                  className="peer sr-only"
                />
                <span
                  className={`flex h-4 w-4 items-center justify-center rounded-[4px] border text-ink transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-champagne ${
                    noLimit
                      ? "border-champagne bg-champagne"
                      : "border-white/25"
                  }`}
                >
                  {noLimit ? <CheckIcon /> : null}
                </span>
                No budget limit
              </label>

              <div className="mt-4">
                <label htmlFor="budget-range" className="sr-only">
                  Maximum price
                </label>
                <input
                  id="budget-range"
                  type="range"
                  min={budgetMin}
                  max={budgetMax}
                  step={100}
                  value={budgetValue}
                  disabled={noLimit}
                  onChange={(event) =>
                    update({ budgetPhp: Number(event.target.value) })
                  }
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-champagne disabled:cursor-not-allowed disabled:opacity-40"
                />
                <div className="mt-1 flex justify-between text-[10px] uppercase tracking-[0.16em] text-bone/40">
                  <span>{formatPrice(budgetMin)}</span>
                  <span>{formatPrice(budgetMax)}</span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {BUDGET_PRESETS.filter(
                  (value) => value >= budgetMin && value <= budgetMax
                ).map((value) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => update({ budgetPhp: value })}
                    aria-pressed={!noLimit && preferences.budgetPhp === value}
                    className={`rounded-full border px-3 py-1.5 text-[11px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne ${
                      !noLimit && preferences.budgetPhp === value
                        ? "border-champagne bg-champagne text-ink"
                        : "border-white/15 text-bone/60 hover:border-white/35 hover:text-bone"
                    }`}
                  >
                    Up to {formatPrice(value)}
                  </button>
                ))}
              </div>
            </div>

            <div className="mt-7">
              <PillGroup
                legend="Audience"
                value={preferences.audience}
                options={AUDIENCES}
                onChange={(audience) =>
                  update({
                    audience,
                    strictAudience:
                      audience === "any" ? false : preferences.strictAudience,
                  })
                }
              />
            </div>

            <label
              className={`mt-4 flex items-start gap-3 text-[12px] leading-relaxed ${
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
                  update({ strictAudience: event.target.checked })
                }
                className="mt-0.5 h-4 w-4 accent-champagne"
              />
              <span>
                Strict audience: remove fragrances marketed to the opposite
                audience. Unisex always stays.
              </span>
            </label>

            <div className="mt-7 rounded-2xl border border-champagne/20 bg-champagne/[0.04] p-5">
              <h3 className="text-[10px] uppercase tracking-[0.24em] text-champagne/80">
                Your brief
              </h3>
              <div className="mt-3">
                <SummaryPills
                  preferences={preferences}
                  noteBySlug={noteBySlug}
                />
              </div>
              {!hasTastePreference(preferences) ? (
                <p className="mt-4 rounded-lg border border-champagne/20 bg-champagne/[0.06] px-3 py-2 text-[11px] leading-relaxed text-champagne/85">
                  Choose at least one note, family, occasion, season, or
                  performance preference so there is something to rank against.
                  Filters alone cannot order the catalog.
                </p>
              ) : null}
            </div>

            <p className="mt-5 text-[11px] leading-relaxed text-bone/45">
              Prices are indicative bottle estimates, not quotes. Match scores
              describe fit with your answers, not a universal ranking. Fragrance
              data may be incomplete; check the manufacturer&apos;s ingredient
              list and patch-test before wearing.
            </p>
          </section>
        ) : null}

        {error ? (
          <p
            role="alert"
            className="mt-5 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-xs leading-relaxed text-red-200"
          >
            {error}
          </p>
        ) : null}

        <div className="mt-8 flex flex-wrap items-center justify-between gap-4 border-t border-white/[0.07] pt-6">
          <button
            type="button"
            onClick={goBack}
            disabled={step === 0}
            className="h-11 rounded-full border border-white/15 px-5 text-[10px] uppercase tracking-[0.2em] text-bone/65 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-30"
          >
            Back
          </button>

          <button
            type="submit"
            disabled={!canContinue || status === "loading"}
            className="h-11 rounded-full bg-champagne px-6 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-35"
          >
            {isLast
              ? status === "loading"
                ? "Matching…"
                : "See my matches"
              : "Continue"}
          </button>
        </div>
      </form>

      <p className="mt-6 text-[11px] leading-relaxed text-bone/40">
        Your answers stay in this browser. There is no account and no server
        storage. You can start over at any time.
      </p>
    </main>
  );
}

function ResultsView({
  result,
  preferences,
  noteBySlug,
  onEdit,
  onReset,
}: {
  result: RecommendationResponse;
  preferences: RecommendationPreferences;
  noteBySlug: Map<string, RecommendationOptionNote>;
  onEdit: () => void;
  onReset: () => void;
}) {
  const shown = result.results.length;
  const noMatches = shown === 0;
  const excluded = result.excluded;

  const excludedParts = (
    [
      ["allergies", excluded.allergy],
      ["required notes", excluded.required],
      ["budget", excluded.budget],
      ["audience", excluded.audience],
    ] as const
  ).filter(([, count]) => count > 0);

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-14 md:px-10 md:py-20">
      <header>
        <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
          <span aria-hidden className="h-px w-10 bg-bone/30" />
          The match · results
        </p>
        <h1 className="mt-6 text-[clamp(2.6rem,6.4vw,4.6rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
          Your
          <span className="block text-champagne">matches.</span>
        </h1>
        <p
          className="mt-5 max-w-2xl text-sm leading-[1.75] text-bone/55"
          role="status"
          aria-live="polite"
        >
          {noMatches
            ? `${excluded.total} of ${result.totalCandidates} fragrances were removed by your hard filters, and no remaining scent cleared the relevance bar.`
            : `${shown} of ${result.totalCandidates} fragrances clear your hard filters and the relevance bar.`}
          {excluded.total > 0
            ? ` ${excluded.total} ${
                excluded.total === 1 ? "scent was" : "scents were"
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
            onClick={onEdit}
            className="text-[10px] uppercase tracking-[0.2em] text-bone/45 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
          >
            Edit preferences
          </button>
        </div>
        <div className="mt-3">
          <SummaryPills preferences={preferences} noteBySlug={noteBySlug} />
        </div>
      </section>

      {excludedParts.length > 0 ? (
        <p className="mt-4 text-[12px] leading-relaxed text-bone/55">
          Removed by hard filters:{" "}
          {excludedParts
            .map(([label, count]) => `${label} (${count})`)
            .join(", ")}
          .
        </p>
      ) : null}

      {noMatches ? (
        <section className="mt-8 rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-14 text-center">
          <p className="text-[10px] uppercase tracking-[0.3em] text-champagne/80">
            No matches
          </p>
          <h2 className="mx-auto mt-4 max-w-md text-xl font-semibold leading-snug">
            {excluded.total >= result.totalCandidates
              ? "Your hard filters removed every fragrance."
              : "No remaining fragrance cleared the relevance bar."}
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-bone/55">
            {excluded.total >= result.totalCandidates
              ? "Try removing a must-include, raising the budget, or loosening a strict audience setting. Allergy exclusions should stay as they are."
              : "Add another loved note, widen a family or season choice, or raise the budget. Allergy exclusions should stay as they are."}
          </p>
          <div className="mt-7 flex flex-wrap justify-center gap-4">
            <button
              type="button"
              onClick={onEdit}
              className="rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
            >
              Adjust preferences
            </button>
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
              {shown} {shown === 1 ? "result" : "results"} ·{" "}
              {result.algorithmVersion}
            </p>
          </div>

          <div className="mt-5 grid gap-4 md:grid-cols-2">
            {result.results.map((match, index) => (
              <MatchCard
                key={match.fragrance.id}
                match={match}
                rank={index + 1}
              />
            ))}
          </div>
        </section>
      )}

      <div className="mt-8 flex flex-wrap items-center gap-4">
        <button
          type="button"
          onClick={onEdit}
          className="rounded-full border border-white/15 px-5 py-2.5 text-[10px] uppercase tracking-[0.18em] text-bone/65 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
        >
          Edit preferences
        </button>
        <button
          type="button"
          onClick={onReset}
          className="text-[10px] uppercase tracking-[0.2em] text-bone/50 transition hover:text-bone"
        >
          Start over
        </button>
        <Link
          href="/finder"
          className="text-[10px] uppercase tracking-[0.22em] text-bone/50 transition hover:text-bone"
        >
          Open the finder
        </Link>
      </div>

      <p className="mt-8 border-t border-white/[0.07] pt-6 text-[11px] leading-relaxed text-bone/45">
        Allergy filters only remove fragrances whose listed notes include a note
        you selected. Fragrance note lists are often incomplete, and
        &ldquo;fragrance&rdquo; ingredients are not fully disclosed. Never treat a
        match as allergen-free — check the manufacturer&apos;s ingredient list and
        patch-test first. Match percentages describe fit with your answers, not a
        universal ranking, and prices are indicative estimates.
      </p>
    </main>
  );
}
