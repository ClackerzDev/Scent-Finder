"use client";

import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import Link from "next/link";
import {
  AUDIENCES,
  SummaryPills,
} from "@/components/preference-summary";
import type { NoteFamily, Occasion } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/config";
import { FeedbackControls } from "@/components/feedback-controls";
import { fetchFeedback } from "@/lib/feedback/client";
import type { FragranceFeedbackInput } from "@/lib/feedback/types";
import {
  fetchAccountPreferences,
  putAccountPreferences,
  type SavedPreferences,
} from "@/lib/preferences/account";
import { preferencesEqual } from "@/lib/recommendations/compare";
import {
  PREFERENCE_LIMITS,
  recommendationPreferencesSchema,
  recommendationRequestSchema,
} from "@/lib/recommendations/input";
import {
  addFeaturedSelection,
  canAddFeaturedSelection,
  featuredSelectionState,
  hasNonFeaturedSelection,
  removeFeaturedSelection,
  resolveFeaturedNotes,
  type ResolvedFeaturedNote,
} from "@/lib/recommendations/featured-notes";
import { sanitizePreferences } from "@/lib/recommendations/sanitize";
import {
  clearAllergyMigrationNotice,
  clearPreferences,
  hasAllergyMigrationNotice,
  savePreferences,
} from "@/lib/recommendations/storage";
import type {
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
 * backed by the canonical `rules-v2` engine in `lib/recommendations`. There is
 * one preference shape, one scorer, one endpoint, and one localStorage key.
 */

type View = "quiz" | "results";

type AccountState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "unverified" }
  | { status: "unavailable" }
  | { status: "signed-in"; email: string; saved: SavedPreferences | null };

type MatchFeedbackState =
  | { status: "loading" }
  | { status: "signed-out" }
  | { status: "unverified" }
  | { status: "unavailable" }
  | { status: "ready"; bySlug: Record<string, FragranceFeedbackInput> };

interface AccountNotice {
  tone: "success" | "error";
  message: string;
}

function selectionCount(preferences: RecommendationPreferences): number {
  return (
    preferences.loveNotes.length +
    preferences.likeNotes.length +
    preferences.avoidNotes.length +
    preferences.requiredNotes.length +
    preferences.families.length +
    preferences.avoidFamilies.length +
    preferences.requiredFamilies.length +
    preferences.occasions.length
  );
}

const NOTE_BUCKETS = [
  "loveNotes",
  "likeNotes",
  "avoidNotes",
  "requiredNotes",
] as const;

type AnyNoteBucket = (typeof NOTE_BUCKETS)[number];

const SEASONS: { value: SeasonPreference; label: string }[] = [
  { value: "any", label: "Any season" },
  { value: "warm", label: "Warm weather" },
  { value: "cool", label: "Cool weather" },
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

const FAMILY_HINT =
  "Fresh: citrus, green, clean · Warm/Sweet: vanilla, amber, spice · Floral: flowers · Woody/Musky: wood, skin, resin · Oud: smoky, resinous.";

type Tone = "love" | "avoid";

function emptyPreferences(): RecommendationPreferences {
  return {
    loveNotes: [],
    likeNotes: [],
    avoidNotes: [],
    requiredNotes: [],
    families: [],
    avoidFamilies: [],
    requiredFamilies: [],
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
    preferences.requiredFamilies.length > 0 ||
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

function AccountBriefPanel({
  account,
  preferences,
  busy,
  notice,
  confirmOverwrite,
  onSave,
  onConfirmSave,
  onCancelOverwrite,
  onLoad,
  onPersistDraft,
}: {
  account: AccountState;
  preferences: RecommendationPreferences;
  busy: boolean;
  notice: AccountNotice | null;
  confirmOverwrite: boolean;
  onSave: () => void;
  onConfirmSave: () => void;
  onCancelOverwrite: () => void;
  onLoad: () => void;
  onPersistDraft: () => void;
}) {
  const saved = account.status === "signed-in" ? account.saved : null;
  const matchesAccount = saved
    ? preferencesEqual(preferences, saved.preferences)
    : false;

  const primaryButton =
    "inline-flex h-9 items-center justify-center rounded-full bg-champagne px-4 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";
  const secondaryButton =
    "inline-flex h-9 items-center justify-center rounded-full border border-white/15 px-4 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";
  const noticeClass = (tone: AccountNotice["tone"]) =>
    tone === "error"
      ? "border-red-400/30 bg-red-400/10 text-red-200"
      : "border-champagne/25 bg-champagne/[0.06] text-bone/75";

  return (
    <section
      aria-label="Account and saved brief"
      className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] px-4 py-4 md:px-5"
    >
      {account.status === "loading" ? (
        <p role="status" className="text-[11px] text-bone/45">
          Checking your account…
        </p>
      ) : null}

      {account.status === "signed-out" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-[11px] leading-relaxed text-bone/55">
            Matching stays anonymous. Sign in if you want to save this brief to
            an account — nothing is stored on the server unless you choose to
            save it.
          </p>
          <Link
            href="/account?next=/match"
            onClick={onPersistDraft}
            className={secondaryButton}
          >
            Sign in to save
          </Link>
        </div>
      ) : null}

      {account.status === "unverified" ? (
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-[11px] leading-relaxed text-bone/55">
            Verify your email address to save this brief and feedback to your
            account. Matching still works while you wait.
          </p>
          <Link href="/account" className={secondaryButton}>
            Verify email
          </Link>
        </div>
      ) : null}

      {account.status === "unavailable" ? (
        <p className="text-[11px] leading-relaxed text-bone/55">
          Account status is unavailable right now. Matching still works without
          an account.
        </p>
      ) : null}

      {account.status === "signed-in" ? (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="min-w-0 break-words text-[10px] uppercase tracking-[0.18em] text-bone/45">
              Signed in as{" "}
              <span className="normal-case tracking-normal text-bone/75">
                {account.email}
              </span>
            </p>
            <Link
              href="/account"
              className="text-[10px] uppercase tracking-[0.18em] text-bone/45 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
            >
              Manage account
            </Link>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] leading-relaxed text-bone/55">
              {account.saved
                ? matchesAccount
                  ? "This brief is saved to your account."
                  : "Your account has a different saved brief."
                : "Save this brief to your account from this browser."}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {account.saved && !matchesAccount ? (
                <button
                  type="button"
                  onClick={onLoad}
                  className={secondaryButton}
                >
                  Load account brief
                </button>
              ) : null}
              {account.saved && matchesAccount ? (
                <span className="inline-flex h-9 items-center rounded-full border border-champagne/35 bg-champagne/10 px-4 text-[10px] uppercase tracking-[0.18em] text-champagne">
                  Saved to account
                </span>
              ) : (
                <button
                  type="button"
                  onClick={onSave}
                  disabled={busy}
                  className={primaryButton}
                >
                  {busy ? "Saving…" : "Save to account"}
                </button>
              )}
            </div>
          </div>

          {confirmOverwrite && account.saved ? (
            <div className="mt-3 rounded-xl border border-champagne/25 bg-champagne/[0.05] px-4 py-3">
              <p className="text-[11px] leading-relaxed text-bone/70">
                Your account already has a different saved brief. Overwrite it
                with the brief currently in this browser?
              </p>
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={onConfirmSave}
                  disabled={busy}
                  className={primaryButton}
                >
                  {busy ? "Saving…" : "Overwrite account brief"}
                </button>
                <button
                  type="button"
                  onClick={onLoad}
                  disabled={busy}
                  className={secondaryButton}
                >
                  Load account brief instead
                </button>
                <button
                  type="button"
                  onClick={onCancelOverwrite}
                  disabled={busy}
                  className="h-9 px-3 text-[10px] uppercase tracking-[0.18em] text-bone/50 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:opacity-40"
                >
                  Cancel
                </button>
              </div>
            </div>
          ) : null}

          {notice ? (
            <p
              role={notice.tone === "error" ? "alert" : "status"}
              className={`mt-3 rounded-xl border px-4 py-2.5 text-[11px] leading-relaxed ${noticeClass(
                notice.tone
              )}`}
            >
              {notice.message}
            </p>
          ) : null}
        </div>
      ) : null}

      {account.status === "signed-out" && notice ? (
        <p
          role={notice.tone === "error" ? "alert" : "status"}
          className={`mt-3 rounded-xl border px-4 py-2.5 text-[11px] leading-relaxed ${noticeClass(
            notice.tone
          )}`}
        >
          {notice.message}
        </p>
      ) : null}
    </section>
  );
}

function MatchCard({
  match,
  rank,
  feedbackState,
  feedback,
  onFeedbackChanged,
}: {
  match: RecommendationMatch;
  rank: number;
  feedbackState: MatchFeedbackState;
  feedback: FragranceFeedbackInput | null;
  onFeedbackChanged: (slug: string, next: FragranceFeedbackInput | null) => void;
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

      <ul className="relative mt-4 space-y-1.5 text-xs leading-relaxed text-bone/60">
        {match.reasons.slice(0, 6).map((reason) => (
          <li key={reason} className="flex gap-2">
            <span
              aria-hidden
              className="mt-[0.45rem] h-1 w-1 shrink-0 rounded-full bg-champagne/70"
            />
            <span>{reason}</span>
          </li>
        ))}
      </ul>

      {feedbackState.status === "ready" ? (
        <FeedbackControls
          slug={fragrance.slug}
          fragranceName={fragrance.name}
          initial={feedback}
          variant="compact"
          onChanged={(next) => onFeedbackChanged(fragrance.slug, next)}
        />
      ) : feedbackState.status === "signed-out" ? (
        <p className="relative mt-4 border-t border-white/[0.07] pt-3 text-[10px] leading-relaxed text-bone/45">
          <Link
            href="/account?next=/match"
            className="text-bone/70 underline underline-offset-4 transition hover:text-bone"
          >
            Sign in
          </Link>{" "}
          to save feedback and nudge your matches.
        </p>
      ) : feedbackState.status === "unverified" ? (
        <p className="relative mt-4 border-t border-white/[0.07] pt-3 text-[10px] leading-relaxed text-bone/45">
          <Link
            href="/account"
            className="text-bone/70 underline underline-offset-4 transition hover:text-bone"
          >
            Verify your email
          </Link>{" "}
          to save feedback and nudge your matches.
        </p>
      ) : null}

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
  const [preferences, setPreferencesState] =
    useState<RecommendationPreferences>(initialPreferences);
  const [account, setAccount] = useState<AccountState>({
    status: "loading",
  });
  const [feedbackState, setFeedbackState] = useState<MatchFeedbackState>({
    status: "loading",
  });
  const [reranking, setReranking] = useState(false);
  const [rerankError, setRerankError] = useState<string | null>(null);
  const [accountNotice, setAccountNotice] = useState<AccountNotice | null>(
    null
  );
  const [accountBusy, setAccountBusy] = useState(false);
  const [confirmOverwrite, setConfirmOverwrite] = useState(false);
  const [step, setStep] = useState(0);

  /**
   * Every user edit goes through this wrapper so a previous account notice or
   * overwrite prompt cannot linger after the brief has changed.
   */
  const setPreferences = (
    updater:
      | RecommendationPreferences
      | ((current: RecommendationPreferences) => RecommendationPreferences)
  ) => {
    setAccountNotice(null);
    setConfirmOverwrite(false);
    setPreferencesState(updater);
  };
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
  const [showMustHave, setShowMustHave] = useState(
    initialPreferences.requiredNotes.length > 0 ||
      initialPreferences.requiredFamilies.length > 0
  );
  const [showPerformance, setShowPerformance] = useState(
    initialPreferences.longevity !== "any" ||
      initialPreferences.sillage !== "any"
  );
  const [showMigrationNotice, setShowMigrationNotice] = useState(() =>
    hasAllergyMigrationNotice()
  );
  const [loveQuery, setLoveQuery] = useState("");
  const [avoidQuery, setAvoidQuery] = useState("");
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

  useEffect(() => {
    // The notice is one-time: the migration flag is cleared after the first
    // client render, so reloading the page does not repeat it.
    if (showMigrationNotice) clearAllergyMigrationNotice();
  }, [showMigrationNotice]);

  useEffect(() => {
    // Reading the account and feedback state is optional: anonymous matching
    // works even if these requests fail. Nothing is written from here.
    const controller = new AbortController();
    let active = true;

    void fetchAccountPreferences({ signal: controller.signal }).then(
      (result) => {
        if (!active) return;
        if (result.ok) {
          setAccount({
            status: "signed-in",
            email: result.data.user.email,
            saved: result.data.saved,
          });
        } else if (result.code === "unauthorized") {
          setAccount({ status: "signed-out" });
        } else if (result.code === "email_not_verified") {
          setAccount({ status: "unverified" });
        } else if (result.code !== "aborted") {
          setAccount({ status: "unavailable" });
        }
      }
    );

    void fetchFeedback({ signal: controller.signal }).then((result) => {
      if (!active) return;
      if (result.ok) {
        const bySlug: Record<string, FragranceFeedbackInput> = {};
        for (const item of result.data) {
          bySlug[item.slug] = {
            wishlist: item.wishlist,
            tried: item.tried,
            owned: item.owned,
            sentiment: item.sentiment,
          };
        }
        setFeedbackState({ status: "ready", bySlug });
      } else if (result.code === "unauthorized") {
        setFeedbackState({ status: "signed-out" });
      } else if (result.code === "email_not_verified") {
        setFeedbackState({ status: "unverified" });
      } else if (result.code !== "aborted") {
        setFeedbackState({ status: "unavailable" });
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, []);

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

      const limit = PREFERENCE_LIMITS[bucket];

      if (list.length >= limit) return current;

      const next = { ...current };
      for (const key of NOTE_BUCKETS) {
        next[key] = current[key].filter((value) => value !== slug);
      }
      next[bucket] = [...next[bucket], slug];
      return next;
    });
  };

  /**
   * Loved families are a soft signal. Must-include families move out of the
   * soft bucket, and avoiding a family removes it from both loved buckets.
   */
  const toggleFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      // A required family is controlled by the must-include toggle; clicking
      // the soft chip must not silently remove the hard requirement.
      if (current.requiredFamilies.includes(family)) return current;

      const loved = current.families.includes(family);

      if (loved) {
        return {
          ...current,
          families: current.families.filter((value) => value !== family),
          requiredFamilies: current.requiredFamilies.filter(
            (value) => value !== family
          ),
        };
      }

      const lovedCount =
        current.families.length + current.requiredFamilies.length;
      if (lovedCount >= PREFERENCE_LIMITS.families) return current;

      return {
        ...current,
        families: [...current.families, family],
        avoidFamilies: current.avoidFamilies.filter(
          (value) => value !== family
        ),
      };
    });
  };

  const toggleRequiredFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      if (current.requiredFamilies.includes(family)) {
        return {
          ...current,
          requiredFamilies: current.requiredFamilies.filter(
            (value) => value !== family
          ),
          families:
            current.families.includes(family) ||
            current.families.length >= PREFERENCE_LIMITS.families
              ? current.families
              : [...current.families, family],
        };
      }

      const loved =
        current.families.includes(family) ||
        current.requiredFamilies.includes(family);
      if (!loved) return current;
      if (
        current.requiredFamilies.length >=
        PREFERENCE_LIMITS.requiredFamilies
      ) {
        return current;
      }

      return {
        ...current,
        families: current.families.filter((value) => value !== family),
        requiredFamilies: [...current.requiredFamilies, family],
      };
    });
  };

  const toggleAvoidFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      if (current.avoidFamilies.includes(family)) {
        return {
          ...current,
          avoidFamilies: current.avoidFamilies.filter(
            (value) => value !== family
          ),
        };
      }

      if (current.avoidFamilies.length >= PREFERENCE_LIMITS.avoidFamilies) {
        return current;
      }

      return {
        ...current,
        avoidFamilies: [...current.avoidFamilies, family],
        families: current.families.filter((value) => value !== family),
        requiredFamilies: current.requiredFamilies.filter(
          (value) => value !== family
        ),
      };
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

      const limit = PREFERENCE_LIMITS[bucket];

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
    setShowMustHave(false);
    setShowPerformance(false);
    setShowMigrationNotice(false);
    setLoveQuery("");
    setAvoidQuery("");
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

  const loadAccountBrief = () => {
    if (account.status !== "signed-in" || !account.saved) return;

    const next = sanitizePreferences(account.saved.preferences, options);
    if (!next) {
      setAccountNotice({
        tone: "error",
        message:
          "That saved brief could not be read. Try saving it again from Match.",
      });
      return;
    }

    const dropped =
      selectionCount(account.saved.preferences) > selectionCount(next);

    setPreferences(next);
    setShowAllLove(hasNonFeaturedSelection(featuredCards, next.loveNotes));
    setShowAllAvoid(hasNonFeaturedSelection(featuredCards, next.avoidNotes));
    setShowMustHave(
      next.requiredNotes.length > 0 || next.requiredFamilies.length > 0
    );
    setShowPerformance(next.longevity !== "any" || next.sillage !== "any");
    setShowRestored(false);
    // Loading is an explicit choice; mirror it locally so refreshing before
    // the next edit restores the same brief.
    const mirrored = savePreferences(next);
    setAccountNotice({
      tone: "success",
      message: dropped
        ? "Loaded your account brief. Some selections are no longer in the catalog and were left out."
        : mirrored
          ? "Loaded your saved account brief into this browser."
          : "Loaded your account brief for this visit, but your browser blocked local storage so it won't survive a refresh.",
    });

    if (view === "results") {
      setView("quiz");
      setResult(null);
      setStep(0);
      setStatus("idle");
      setError(null);
      window.scrollTo({ top: 0, behavior: "auto" });
    }
  };

  const saveToAccount = async (overwrite: boolean) => {
    if (account.status !== "signed-in" || accountBusy) return;

    const parsed = recommendationPreferencesSchema.safeParse(preferences);
    if (!parsed.success) {
      setConfirmOverwrite(false);
      setAccountNotice({
        tone: "error",
        message:
          parsed.error.issues[0]?.message ??
          "Those preferences do not look right.",
      });
      return;
    }

    const current = parsed.data;
    if (
      !overwrite &&
      account.saved &&
      !preferencesEqual(current, account.saved.preferences)
    ) {
      setAccountNotice(null);
      setConfirmOverwrite(true);
      return;
    }

    const email = account.email;
    setConfirmOverwrite(false);
    setAccountNotice(null);
    setAccountBusy(true);

    const result = await putAccountPreferences(current);
    setAccountBusy(false);

    if (result.ok) {
      setAccount({ status: "signed-in", email, saved: result.data });
      // Keep the browser copy in step with a confirmed account save.
      savePreferences(current);
      setShowRestored(false);
      setAccountNotice({ tone: "success", message: "Saved to your account." });
      return;
    }

    if (result.code === "unauthorized") {
      setAccount({ status: "signed-out" });
      setAccountNotice({
        tone: "error",
        message: "Your session has ended. Sign in again to save this brief.",
      });
      return;
    }

    if (result.status === 422) {
      setAccountNotice({
        tone: "error",
        message:
          "Some selected notes, families, or occasions are no longer in the catalog. Refresh the page and pick again.",
      });
    } else if (result.status === 429) {
      setAccountNotice({
        tone: "error",
        message: "Too many requests. Wait a moment, then try again.",
      });
    } else if (result.status === 413) {
      setAccountNotice({
        tone: "error",
        message: "That preference payload was too large.",
      });
    } else {
      setAccountNotice({
        tone: "error",
        message: "We couldn't save your brief right now. Try again.",
      });
    }
  };

  const persistDraftForSignIn = () => {
    // Keep the current draft in this browser before sending the visitor to
    // sign in, so /match can restore it after the round trip.
    const parsed = recommendationPreferencesSchema.safeParse(preferences);
    if (parsed.success) savePreferences(parsed.data);
  };

  const accountPanel = (
    <AccountBriefPanel
      account={account}
      preferences={preferences}
      busy={accountBusy}
      notice={accountNotice}
      confirmOverwrite={confirmOverwrite}
      onSave={() => void saveToAccount(false)}
      onConfirmSave={() => void saveToAccount(true)}
      onCancelOverwrite={() => setConfirmOverwrite(false)}
      onLoad={loadAccountBrief}
      onPersistDraft={persistDraftForSignIn}
    />
  );

  const refreshRecommendations = async (
    nextPreferences: RecommendationPreferences
  ) => {
    const parsed = recommendationRequestSchema.safeParse(nextPreferences);
    if (!parsed.success) return;
    setReranking(true);
    setRerankError(null);
    try {
      const response = await fetch("/api/recommendations", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(parsed.data),
        cache: "no-store",
      });
      const payload: unknown = await response.json().catch(() => null);
      if (!response.ok) {
        setRerankError(
          response.status === 429
            ? "Too many requests. Wait a moment, then try again."
            : "We couldn't update your matches right now. Try again."
        );
        return;
      }
      if (!isRecommendationResponse(payload)) {
        setRerankError("We received an unexpected response. Try again.");
        return;
      }
      setResult(payload);
    } catch {
      setRerankError(
        "We couldn't reach the matching service. Check your connection and try again."
      );
    } finally {
      setReranking(false);
    }
  };

  const handleFeedbackChanged = (
    slug: string,
    next: FragranceFeedbackInput | null
  ) => {
    setFeedbackState((current) => {
      if (current.status !== "ready") return current;
      const bySlug = { ...current.bySlug };
      if (next) bySlug[slug] = next;
      else delete bySlug[slug];
      return { status: "ready", bySlug };
    });
    // The feedback write has already succeeded, so the refetch sees the new
    // state and re-ranks with the same brief before applying floor/sort/slice.
    void refreshRecommendations(preferences);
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
        accountPanel={accountPanel}
        feedbackState={feedbackState}
        reranking={reranking}
        rerankError={rerankError}
        onFeedbackChanged={handleFeedbackChanged}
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
  const avoidMax = PREFERENCE_LIMITS.avoidNotes;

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
          Four short questions. Loved notes shape the ranking, avoids are hard
          exclusions, and must-includes are hard requirements. Every match
          explains itself.
        </p>
      </header>

      <div className="hidden md:block">{accountPanel}</div>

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

      {showMigrationNotice ? (
        <div className="mt-4 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <p className="max-w-lg text-[11px] leading-relaxed text-bone/55">
              Your saved allergy selections now sit in{" "}
              <span className="text-bone">Avoid</span>. They are treated as
              ordinary taste exclusions, not an ingredient or safety check, so
              review them on the next step.
            </p>
            <button
              type="button"
              onClick={() => setShowMigrationNotice(false)}
              className="text-[10px] uppercase tracking-[0.16em] text-bone/50 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
            >
              Got it
            </button>
          </div>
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
                {options.families
                  .filter(
                    (family) => !preferences.requiredFamilies.includes(family)
                  )
                  .map((family) => (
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

              {preferences.families.length > 0 ||
              preferences.requiredFamilies.length > 0 ? (
                <div className="mt-5">
                  <p className="text-[10px] uppercase tracking-[0.26em] text-bone/45">
                    Make one a must-include
                  </p>
                  <p className="mt-2 text-[11px] leading-relaxed text-bone/45">
                    Optional. Every result must carry this family. A
                    must-include family is no longer counted as a soft loved
                    family.
                  </p>
                  <div className="mt-3 flex flex-wrap gap-2">
                    {[
                      ...new Set([
                        ...preferences.families,
                        ...preferences.requiredFamilies,
                      ]),
                    ].map((family) => {
                      const active =
                        preferences.requiredFamilies.includes(family);
                      const atLimit =
                        preferences.requiredFamilies.length >=
                          PREFERENCE_LIMITS.requiredFamilies &&
                        !active;
                      return (
                        <Chip
                          key={family}
                          tone="love"
                          active={active}
                          disabled={atLimit}
                          onClick={() => toggleRequiredFamily(family)}
                        >
                          {active ? `Must: ${family}` : family}
                        </Chip>
                      );
                    })}
                  </div>
                </div>
              ) : null}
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
                {preferences.requiredNotes.length > 0 ||
                preferences.requiredFamilies.length > 0 ? (
                  <span className="text-champagne">
                    {preferences.requiredNotes.length +
                      preferences.requiredFamilies.length}{" "}
                    set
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
              What to avoid
            </h2>
            <p className="mt-3 text-sm leading-relaxed text-bone/55">
              Avoids are hard exclusions. Any fragrance whose curated notes or
              families include one of these is removed before ranking, never
              just scored lower.
            </p>

            <fieldset className="mt-7">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Everyday notes
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                Optional. You can select up to {avoidMax} notes. Matching
                fragrances are removed from the results.
              </p>
              <FeaturedNoteCards
                cards={featuredCards}
                selected={preferences.avoidNotes}
                tone="avoid"
                maxSelected={avoidMax}
                onToggle={(card) => toggleFeatured("avoidNotes", card)}
              />
            </fieldset>

            <SelectedNoteChips
              slugs={preferences.avoidNotes}
              noteBySlug={noteBySlug}
              cards={featuredCards}
              tone="avoid"
              onRemove={(slug) => toggleNote("avoidNotes", slug)}
              onRemoveGroup={(card) => toggleFeatured("avoidNotes", card)}
            />

            <div className="mt-7 border-t border-white/[0.07] pt-6">
              <button
                type="button"
                aria-expanded={showAllAvoid}
                aria-controls="avoid-note-panel"
                onClick={() => setShowAllAvoid((current) => !current)}
                className="inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-bone/60 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                {showAllAvoid
                  ? "Hide the full note list"
                  : `Browse all ${options.notes.length} notes`}
                <span aria-hidden className="text-sm leading-none">
                  {showAllAvoid ? "\u2212" : "+"}
                </span>
              </button>

              {showAllAvoid ? (
                <div id="avoid-note-panel" className="mt-4">
                  <NotePicker
                    notes={options.notes}
                    selected={preferences.avoidNotes}
                    tone="avoid"
                    query={avoidQuery}
                    onQueryChange={setAvoidQuery}
                    onToggle={(slug) => toggleNote("avoidNotes", slug)}
                    maxSelected={avoidMax}
                    idPrefix="avoid"
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Looking for something specific? Open the full list.
                </p>
              )}
            </div>

            <fieldset className="mt-7 border-t border-white/[0.07] pt-6">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Or avoid a broader family
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                Optional. Any fragrance tagged with an avoided family is
                removed, up to {PREFERENCE_LIMITS.avoidFamilies} families.
              </p>
              <div className="flex flex-wrap gap-2">
                {options.families.map((family) => (
                  <Chip
                    key={family}
                    tone="avoid"
                    active={preferences.avoidFamilies.includes(family)}
                    onClick={() => toggleAvoidFamily(family)}
                  >
                    {family}
                  </Chip>
                ))}
              </div>
            </fieldset>

            <p className="mt-6 rounded-xl border border-white/10 bg-white/[0.02] px-4 py-3 text-[11px] leading-relaxed text-bone/50">
              Avoids use the curated note and family tags on this site, not a
              manufacturer ingredient list. They are a taste filter, not an
              allergy or safety check.
            </p>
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

      <div className="md:hidden">{accountPanel}</div>

      <p className="mt-6 text-[11px] leading-relaxed text-bone/40">
        Matching works without an account. Your answers stay in this browser
        unless you sign in and choose Save to account. You can start over at
        any time.
      </p>
    </main>
  );
}

function ResultsView({
  result,
  preferences,
  noteBySlug,
  accountPanel,
  feedbackState,
  reranking,
  rerankError,
  onFeedbackChanged,
  onEdit,
  onReset,
}: {
  result: RecommendationResponse;
  preferences: RecommendationPreferences;
  noteBySlug: Map<string, RecommendationOptionNote>;
  accountPanel: ReactNode;
  feedbackState: MatchFeedbackState;
  reranking: boolean;
  rerankError: string | null;
  onFeedbackChanged: (slug: string, next: FragranceFeedbackInput | null) => void;
  onEdit: () => void;
  onReset: () => void;
}) {
  const shown = result.results.length;
  const noMatches = shown === 0;
  const excluded = result.excluded;

  const excludedParts = (
    [
      ["avoids", excluded.avoid],
      ["must-includes", excluded.required],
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

      <div className="hidden md:block">{accountPanel}</div>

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
              ? "Try removing a must-include, raising the budget, or loosening a strict audience setting. Avoids are hard exclusions, so keep them as they are unless your taste has changed."
              : "Add another loved note, widen a family or season choice, or raise the budget. Avoids are hard exclusions, so keep them as they are unless your taste has changed."}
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
              {result.feedbackApplied ? " · feedback applied" : ""}
            </p>
          </div>

          {reranking ? (
            <p role="status" className="mt-3 text-[11px] text-bone/45">
              Updating matches with your feedback…
            </p>
          ) : null}
          {rerankError ? (
            <p
              role="alert"
              className="mt-3 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-2.5 text-[11px] leading-relaxed text-red-200"
            >
              {rerankError}
            </p>
          ) : null}

          <div
            className={`mt-5 grid gap-4 md:grid-cols-2 ${
              reranking ? "opacity-70" : ""
            }`}
            aria-busy={reranking}
          >
            {result.results.map((match, index) => (
              <MatchCard
                key={match.fragrance.id}
                match={match}
                rank={index + 1}
                feedbackState={feedbackState}
                feedback={
                  feedbackState.status === "ready"
                    ? (feedbackState.bySlug[match.fragrance.slug] ?? null)
                    : null
                }
                onFeedbackChanged={onFeedbackChanged}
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

      <div className="md:hidden">{accountPanel}</div>

      <p className="mt-8 border-t border-white/[0.07] pt-6 text-[11px] leading-relaxed text-bone/45">
        Avoid and must-include filters use the curated notes and families on
        this site. Fragrance note lists are often incomplete, and
        &ldquo;fragrance&rdquo; ingredients are not fully disclosed. A match is
        never a guarantee of being allergen-free — check the manufacturer&apos;s
        ingredient list and patch-test first. Match percentages describe fit
        with your answers, not a universal ranking, and prices are indicative
        estimates.
      </p>
    </main>
  );
}
