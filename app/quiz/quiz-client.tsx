"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import type { NoteFamily, Occasion, Season } from "@/lib/catalog/types";
import { formatPrice } from "@/lib/config";
import {
  AUDIENCE_PREFERENCE_VALUES,
  createEmptyPreferences,
  MAX_AVOIDED_NOTES,
  MAX_LOVED_NOTES,
  MAX_MUST_HAVE,
  PREFERENCES_VERSION,
  preferencesSchema,
  type AudiencePreference,
  type Preferences,
} from "@/lib/matching/preferences";
import {
  clearPreferences,
  savePreferences,
} from "@/lib/matching/storage";
import { useStoredPreferences } from "@/lib/matching/use-preferences";
import {
  addFeaturedSelection,
  canAddFeaturedSelection,
  collapseFeaturedNoteLabels,
  featuredSelectionState,
  hasNonFeaturedSelection,
  removeFeaturedSelection,
  resolveFeaturedNotes,
  type ResolvedFeaturedNote,
} from "@/lib/matching/featured-notes";
import type {
  QuizNoteOption,
  QuizOptions,
} from "@/lib/matching/types";

const AUDIENCE_LABELS: Record<AudiencePreference, string> = {
  any: "No preference",
  masculine: "Masculine",
  feminine: "Feminine",
  unisex: "Unisex",
};

const FAMILY_HINT =
  "Fresh: citrus, green, clean · Warm/Sweet: vanilla, amber, spice · Floral: flowers · Woody/Musky: wood, skin, resin · Oud: smoky, resinous.";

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

function Chip({
  children,
  active,
  tone,
  onClick,
  disabled,
  ariaPressed,
}: {
  children: React.ReactNode;
  active: boolean;
  tone: "love" | "avoid";
  onClick: () => void;
  disabled?: boolean;
  ariaPressed?: boolean;
}) {
  const activeClass =
    tone === "love"
      ? "border-champagne bg-champagne text-ink"
      : "border-bone/70 bg-bone/85 text-ink";
  const inactiveClass =
    "border-white/15 bg-white/[0.02] text-bone/65 hover:border-white/35 hover:text-bone";

  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={ariaPressed ?? active}
      className={`rounded-full border px-4 py-2 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40 ${
        active ? activeClass : inactiveClass
      }`}
    >
      {children}
    </button>
  );
}

function FamilyChips({
  families,
  selected,
  tone,
  onToggle,
}: {
  families: readonly NoteFamily[];
  selected: readonly NoteFamily[];
  tone: "love" | "avoid";
  onToggle: (family: NoteFamily) => void;
}) {
  return (
    <div className="flex flex-wrap gap-2">
      {families.map((family) => (
        <Chip
          key={family}
          tone={tone}
          active={selected.includes(family)}
          onClick={() => onToggle(family)}
        >
          {family}
        </Chip>
      ))}
    </div>
  );
}

function FeaturedNoteCards({
  cards,
  selected,
  tone,
  maxSelected,
  onToggle,
}: {
  cards: readonly ResolvedFeaturedNote<QuizNoteOption>[];
  selected: readonly string[];
  tone: "love" | "avoid";
  maxSelected: number;
  onToggle: (card: ResolvedFeaturedNote<QuizNoteOption>) => void;
}) {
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
          !complete &&
          !canAddFeaturedSelection(card, selected, maxSelected);

        const activeClass =
          tone === "love"
            ? "border-champagne/60 bg-champagne/[0.08]"
            : "border-bone/45 bg-bone/[0.07]";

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
  noteBySlug: Map<string, QuizNoteOption>;
  cards: readonly ResolvedFeaturedNote<QuizNoteOption>[];
  tone: "love" | "avoid";
  onRemove: (slug: string) => void;
  onRemoveGroup: (card: ResolvedFeaturedNote<QuizNoteOption>) => void;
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
                partial
                  ? ` (${selectedCount} of ${totalCount} selected)`
                  : ""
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
  notes: readonly QuizNoteOption[];
  selected: readonly string[];
  tone: "love" | "avoid";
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
              const activeClass =
                tone === "love"
                  ? "border-champagne bg-champagne text-ink"
                  : "border-bone/70 bg-bone/85 text-ink";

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
                          ? activeClass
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
  families,
  notes,
  preferences,
  onToggleFamily,
  onToggleNote,
}: {
  families: readonly NoteFamily[];
  notes: readonly QuizNoteOption[];
  preferences: Preferences;
  onToggleFamily: (family: NoteFamily) => void;
  onToggleNote: (slug: string) => void;
}) {
  const noteBySlug = useMemo(
    () => new Map(notes.map((note) => [note.slug, note])),
    [notes]
  );

  const items: {
    key: string;
    label: string;
    selected: boolean;
    onToggle: () => void;
  }[] = [
    ...families
      .filter((family) => preferences.lovedFamilies.includes(family))
      .map((family) => ({
        key: `family-${family}`,
        label: family,
        selected: preferences.mustHaveFamilies.includes(family),
        onToggle: () => onToggleFamily(family),
      })),
    ...preferences.lovedNotes.map((slug) => ({
      key: `note-${slug}`,
      label: noteBySlug.get(slug)?.name ?? slug,
      selected: preferences.mustHaveNotes.includes(slug),
      onToggle: () => onToggleNote(slug),
    })),
  ];

  if (items.length === 0) return null;

  const count =
    preferences.mustHaveFamilies.length + preferences.mustHaveNotes.length;
  const atLimit = count >= MAX_MUST_HAVE;

  return (
    <div className="mt-6 rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
          Must include
        </h3>
        <span className="text-[10px] uppercase tracking-[0.18em] text-bone/40">
          {count}/{MAX_MUST_HAVE} required
        </span>
      </div>
      <p className="mt-2 text-[11px] leading-relaxed text-bone/50">
        Optional. Star up to three loved families or notes and every match must
        contain them. This is a hard filter.
      </p>
      <div className="mt-3 flex flex-wrap gap-2">
        {items.map((item) => {
          const disabled = !item.selected && atLimit;
          return (
            <button
              key={item.key}
              type="button"
              onClick={item.onToggle}
              disabled={disabled}
              aria-pressed={item.selected}
              className={`inline-flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40 ${
                item.selected
                  ? "border-champagne bg-champagne text-ink"
                  : "border-white/15 text-bone/65 hover:border-white/35 hover:text-bone"
              }`}
            >
              <StarIcon filled={item.selected} />
              {item.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function RadioOption({
  name,
  value,
  checked,
  label,
  onChange,
}: {
  name: string;
  value: string;
  checked: boolean;
  label: string;
  onChange: (value: string) => void;
}) {
  return (
    <label className="group flex cursor-pointer items-center gap-3 rounded-lg px-1 py-2 text-sm text-bone/65 transition hover:text-bone">
      <input
        type="radio"
        name={name}
        value={value}
        checked={checked}
        onChange={() => onChange(value)}
        className="peer sr-only"
      />
      <span
        className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-full border transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-champagne ${
          checked
            ? "border-champagne"
            : "border-white/25 group-hover:border-white/45"
        }`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full bg-champagne transition ${
            checked ? "opacity-100" : "opacity-0"
          }`}
        />
      </span>
      {label}
    </label>
  );
}

function sanitizeSavedPreferences(
  saved: Preferences,
  options: QuizOptions
): Preferences | null {
  const known = new Set(options.notes.map((note) => note.slug));
  const knownNotes = (slugs: string[]) =>
    slugs.filter((slug) => known.has(slug));
  const clampBudget = (value: number | null) =>
    value === null
      ? null
      : Math.min(
          Math.max(value, options.priceMin),
          Math.max(options.priceMin, options.priceMax)
        );

  const next: Preferences = {
    ...saved,
    lovedNotes: knownNotes(saved.lovedNotes),
    mustHaveNotes: knownNotes(saved.mustHaveNotes),
    avoidedNotes: knownNotes(saved.avoidedNotes),
    maxPricePhp: clampBudget(saved.maxPricePhp),
  };

  if (next.lovedFamilies.length === 0 && next.lovedNotes.length === 0) {
    return null;
  }

  return next;
}

export function QuizClient({ options }: { options: QuizOptions }) {
  const saved = useStoredPreferences();

  if (saved === undefined) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
        <div aria-busy="true" aria-label="Loading quiz">
          <div className="h-3 w-24 rounded bg-white/10" />
          <div className="mt-6 h-12 w-2/3 rounded bg-white/10" />
          <div className="mt-10 h-72 rounded-3xl border border-white/10 bg-white/[0.02]" />
        </div>
      </main>
    );
  }

  const initialPreferences =
    (saved === null ? null : sanitizeSavedPreferences(saved, options)) ??
    createEmptyPreferences();

  return (
    <QuizForm options={options} initialPreferences={initialPreferences} />
  );
}

function QuizForm({
  options,
  initialPreferences,
}: {
  options: QuizOptions;
  initialPreferences: Preferences;
}) {
  const router = useRouter();
  const [preferences, setPreferences] =
    useState<Preferences>(initialPreferences);
  const [step, setStep] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [loveQuery, setLoveQuery] = useState("");
  const [avoidQuery, setAvoidQuery] = useState("");

  const noteBySlug = useMemo(
    () => new Map(options.notes.map((note) => [note.slug, note])),
    [options.notes]
  );

  const featuredCards = useMemo(
    () => resolveFeaturedNotes(options.notes),
    [options.notes]
  );

  const [showAllLove, setShowAllLove] = useState(() =>
    hasNonFeaturedSelection(featuredCards, initialPreferences.lovedNotes)
  );
  const [showAllAvoid, setShowAllAvoid] = useState(() =>
    hasNonFeaturedSelection(featuredCards, initialPreferences.avoidedNotes)
  );
  const [showAdvanced, setShowAdvanced] = useState(
    initialPreferences.mustHaveFamilies.length +
      initialPreferences.mustHaveNotes.length >
      0
  );
  const headingRef = useRef<HTMLHeadingElement>(null);
  const lastStep = useRef(step);

  useEffect(() => {
    if (lastStep.current === step) return;
    lastStep.current = step;
    headingRef.current?.focus();
  }, [step]);

  const update = (patch: Partial<Preferences>) =>
    setPreferences((current) => ({ ...current, ...patch }));

  const toggleLovedFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      if (current.lovedFamilies.includes(family)) {
        return {
          ...current,
          lovedFamilies: current.lovedFamilies.filter(
            (item) => item !== family
          ),
          mustHaveFamilies: current.mustHaveFamilies.filter(
            (item) => item !== family
          ),
        };
      }
      return {
        ...current,
        lovedFamilies: [...current.lovedFamilies, family],
        avoidedFamilies: current.avoidedFamilies.filter(
          (item) => item !== family
        ),
      };
    });
  };

  const toggleAvoidedFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      if (current.avoidedFamilies.includes(family)) {
        return {
          ...current,
          avoidedFamilies: current.avoidedFamilies.filter(
            (item) => item !== family
          ),
        };
      }
      return {
        ...current,
        avoidedFamilies: [...current.avoidedFamilies, family],
        lovedFamilies: current.lovedFamilies.filter(
          (item) => item !== family
        ),
        mustHaveFamilies: current.mustHaveFamilies.filter(
          (item) => item !== family
        ),
      };
    });
  };

  const toggleLovedNote = (slug: string) => {
    setPreferences((current) => {
      if (current.lovedNotes.includes(slug)) {
        return {
          ...current,
          lovedNotes: current.lovedNotes.filter((item) => item !== slug),
          mustHaveNotes: current.mustHaveNotes.filter(
            (item) => item !== slug
          ),
        };
      }
      if (current.lovedNotes.length >= MAX_LOVED_NOTES) return current;
      return {
        ...current,
        lovedNotes: [...current.lovedNotes, slug],
        avoidedNotes: current.avoidedNotes.filter((item) => item !== slug),
      };
    });
  };

  const toggleAvoidedNote = (slug: string) => {
    setPreferences((current) => {
      if (current.avoidedNotes.includes(slug)) {
        return {
          ...current,
          avoidedNotes: current.avoidedNotes.filter(
            (item) => item !== slug
          ),
        };
      }
      if (current.avoidedNotes.length >= MAX_AVOIDED_NOTES) return current;
      return {
        ...current,
        avoidedNotes: [...current.avoidedNotes, slug],
        lovedNotes: current.lovedNotes.filter((item) => item !== slug),
        mustHaveNotes: current.mustHaveNotes.filter(
          (item) => item !== slug
        ),
      };
    });
  };

  const toggleLovedFeatured = (
    card: ResolvedFeaturedNote<QuizNoteOption>
  ) => {
    setPreferences((current) => {
      const { state } = featuredSelectionState(card, current.lovedNotes);

      if (state === "complete") {
        const next = removeFeaturedSelection(card, current.lovedNotes);
        return {
          ...current,
          lovedNotes: next,
          mustHaveNotes: current.mustHaveNotes.filter((slug) =>
            next.includes(slug)
          ),
        };
      }

      if (
        !canAddFeaturedSelection(card, current.lovedNotes, MAX_LOVED_NOTES)
      ) {
        return current;
      }

      const next = addFeaturedSelection(card, current.lovedNotes);
      const members = new Set(card.memberSlugs);
      return {
        ...current,
        lovedNotes: next,
        avoidedNotes: current.avoidedNotes.filter(
          (slug) => !members.has(slug)
        ),
      };
    });
  };

  const removeLovedFeatured = (
    card: ResolvedFeaturedNote<QuizNoteOption>
  ) => {
    setPreferences((current) => {
      const next = removeFeaturedSelection(card, current.lovedNotes);
      return {
        ...current,
        lovedNotes: next,
        mustHaveNotes: current.mustHaveNotes.filter((slug) =>
          next.includes(slug)
        ),
      };
    });
  };

  const toggleAvoidedFeatured = (
    card: ResolvedFeaturedNote<QuizNoteOption>
  ) => {
    setPreferences((current) => {
      const { state } = featuredSelectionState(card, current.avoidedNotes);

      if (state === "complete") {
        return {
          ...current,
          avoidedNotes: removeFeaturedSelection(card, current.avoidedNotes),
        };
      }

      if (
        !canAddFeaturedSelection(
          card,
          current.avoidedNotes,
          MAX_AVOIDED_NOTES
        )
      ) {
        return current;
      }

      const next = addFeaturedSelection(card, current.avoidedNotes);
      const members = new Set(card.memberSlugs);
      return {
        ...current,
        avoidedNotes: next,
        lovedNotes: current.lovedNotes.filter((slug) => !members.has(slug)),
        mustHaveNotes: current.mustHaveNotes.filter(
          (slug) => !members.has(slug)
        ),
      };
    });
  };

  const removeAvoidedFeatured = (
    card: ResolvedFeaturedNote<QuizNoteOption>
  ) => {
    setPreferences((current) => ({
      ...current,
      avoidedNotes: removeFeaturedSelection(card, current.avoidedNotes),
    }));
  };

  const toggleMustHaveFamily = (family: NoteFamily) => {
    setPreferences((current) => {
      if (current.mustHaveFamilies.includes(family)) {
        return {
          ...current,
          mustHaveFamilies: current.mustHaveFamilies.filter(
            (item) => item !== family
          ),
        };
      }
      const count =
        current.mustHaveFamilies.length + current.mustHaveNotes.length;
      if (count >= MAX_MUST_HAVE) return current;
      return {
        ...current,
        mustHaveFamilies: [...current.mustHaveFamilies, family],
      };
    });
  };

  const toggleMustHaveNote = (slug: string) => {
    setPreferences((current) => {
      if (current.mustHaveNotes.includes(slug)) {
        return {
          ...current,
          mustHaveNotes: current.mustHaveNotes.filter(
            (item) => item !== slug
          ),
        };
      }
      const count =
        current.mustHaveFamilies.length + current.mustHaveNotes.length;
      if (count >= MAX_MUST_HAVE) return current;
      return {
        ...current,
        mustHaveNotes: [...current.mustHaveNotes, slug],
      };
    });
  };

  const hasLove =
    preferences.lovedFamilies.length > 0 ||
    preferences.lovedNotes.length > 0;
  const canContinue = step !== 0 || hasLove;
  const isLast = step === 3;

  const goNext = () => {
    if (!canContinue) return;
    setStep((current) => Math.min(3, current + 1));
  };

  const goBack = () => {
    setStep((current) => Math.max(0, current - 1));
  };

  const startOver = () => {
    clearPreferences();
    setPreferences(createEmptyPreferences());
    setStep(0);
    setError(null);
    setLoveQuery("");
    setAvoidQuery("");
    setShowAllLove(false);
    setShowAllAvoid(false);
    setShowAdvanced(false);
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    if (!isLast) {
      goNext();
      return;
    }

    const parsed = preferencesSchema.safeParse({
      ...preferences,
      version: PREFERENCES_VERSION,
    });

    if (!parsed.success) {
      setError(
        "Please review your answers. You need at least one loved family or note, and must-haves must be loved first."
      );
      return;
    }

    if (!savePreferences(parsed.data)) {
      setError(
        "Your browser blocked local storage. Allow site data for this site, then try again."
      );
      return;
    }

    router.push("/quiz/results");
  };

  if (options.notes.length === 0) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
        <p className="text-[10px] uppercase tracking-[0.36em] text-bone/55">
          The quiz
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.04em]">
          The catalog is
          <span className="block text-champagne">not available.</span>
        </h1>
        <p className="mt-6 max-w-lg text-sm leading-relaxed text-bone/55">
          The quiz needs a seeded catalog. You can still browse the finder.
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

  const mustHaveCount =
    preferences.mustHaveFamilies.length + preferences.mustHaveNotes.length;
  const budgetValue = preferences.maxPricePhp ?? options.priceMax;
  const noLimit = preferences.maxPricePhp === null;

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
      <header>
        <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
          <span aria-hidden className="h-px w-10 bg-bone/30" />
          The quiz
        </p>
        <h1 className="mt-6 text-[clamp(2.5rem,6vw,4.2rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
          Tell us your
          <span className="block text-champagne">taste.</span>
        </h1>
        <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
          Four short questions. Loved notes shape the ranking, avoided notes and
          must-haves are hard filters, and every match explains itself.
        </p>
      </header>

      <div className="mt-10">
        <div className="flex items-center justify-between gap-4">
          <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
            Step {step + 1} of 4
          </p>
          <button
            type="button"
            onClick={startOver}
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

      <form
        onSubmit={handleSubmit}
        className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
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
                {MAX_LOVED_NOTES} notes in total.
              </p>
              <FeaturedNoteCards
                cards={featuredCards}
                selected={preferences.lovedNotes}
                tone="love"
                maxSelected={MAX_LOVED_NOTES}
                onToggle={toggleLovedFeatured}
              />
            </fieldset>

            <SelectedNoteChips
              slugs={preferences.lovedNotes}
              noteBySlug={noteBySlug}
              cards={featuredCards}
              tone="love"
              onRemove={toggleLovedNote}
              onRemoveGroup={removeLovedFeatured}
            />

            <fieldset className="mt-7 border-t border-white/[0.07] pt-6">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Or pick a broader family
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                {FAMILY_HINT}
              </p>
              <FamilyChips
                families={options.families}
                selected={preferences.lovedFamilies}
                tone="love"
                onToggle={toggleLovedFamily}
              />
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
                    selected={preferences.lovedNotes}
                    tone="love"
                    query={loveQuery}
                    onQueryChange={setLoveQuery}
                    onToggle={toggleLovedNote}
                    maxSelected={MAX_LOVED_NOTES}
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
                aria-expanded={showAdvanced}
                aria-controls="love-advanced-panel"
                onClick={() => setShowAdvanced((current) => !current)}
                className="inline-flex items-center gap-3 text-[10px] uppercase tracking-[0.22em] text-bone/60 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                Advanced · must-have filters
                {mustHaveCount > 0 ? (
                  <span className="text-champagne">
                    {mustHaveCount}/{MAX_MUST_HAVE}
                  </span>
                ) : null}
                <span aria-hidden className="text-sm leading-none">
                  {showAdvanced ? "\u2212" : "+"}
                </span>
              </button>

              {showAdvanced ? (
                <div id="love-advanced-panel">
                  <MustHavePicker
                    families={options.families}
                    notes={options.notes}
                    preferences={preferences}
                    onToggleFamily={toggleMustHaveFamily}
                    onToggleNote={toggleMustHaveNote}
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Optional. Require up to {MAX_MUST_HAVE} loved families or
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
              Pick the directions you dislike. These are hard filters: anything
              that lists one of those notes is removed. This is a preference
              filter, not an ingredient or allergy check.
            </p>

            <fieldset className="mt-7">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Everyday notes
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                Optional. You can avoid up to {MAX_AVOIDED_NOTES} notes.
              </p>
              <FeaturedNoteCards
                cards={featuredCards}
                selected={preferences.avoidedNotes}
                tone="avoid"
                maxSelected={MAX_AVOIDED_NOTES}
                onToggle={toggleAvoidedFeatured}
              />
            </fieldset>

            <SelectedNoteChips
              slugs={preferences.avoidedNotes}
              noteBySlug={noteBySlug}
              cards={featuredCards}
              tone="avoid"
              onRemove={toggleAvoidedNote}
              onRemoveGroup={removeAvoidedFeatured}
            />

            <fieldset className="mt-7 border-t border-white/[0.07] pt-6">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Or exclude a broader family
              </legend>
              <p className="mb-3 text-[11px] leading-relaxed text-bone/45">
                {FAMILY_HINT}
              </p>
              <FamilyChips
                families={options.families}
                selected={preferences.avoidedFamilies}
                tone="avoid"
                onToggle={toggleAvoidedFamily}
              />
            </fieldset>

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
                    selected={preferences.avoidedNotes}
                    tone="avoid"
                    query={avoidQuery}
                    onQueryChange={setAvoidQuery}
                    onToggle={toggleAvoidedNote}
                    maxSelected={MAX_AVOIDED_NOTES}
                    idPrefix="avoid"
                  />
                </div>
              ) : (
                <p className="mt-2 text-[11px] leading-relaxed text-bone/40">
                  Looking for something specific? Open the full list.
                </p>
              )}
            </div>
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

            <div className="mt-7 grid gap-8 sm:grid-cols-2">
              <fieldset>
                <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                  Occasion
                </legend>
                <div className="space-y-1">
                  <RadioOption
                    name="occasion"
                    value=""
                    checked={preferences.occasion === null}
                    label="Any occasion"
                    onChange={() => update({ occasion: null })}
                  />
                  {options.occasions.map((occasion) => (
                    <RadioOption
                      key={occasion}
                      name="occasion"
                      value={occasion}
                      checked={preferences.occasion === occasion}
                      label={occasion}
                      onChange={() =>
                        update({ occasion: occasion as Occasion })
                      }
                    />
                  ))}
                </div>
              </fieldset>

              <fieldset>
                <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                  Season
                </legend>
                <div className="space-y-1">
                  <RadioOption
                    name="season"
                    value=""
                    checked={preferences.season === null}
                    label="Any season"
                    onChange={() => update({ season: null })}
                  />
                  {options.seasons.map((season) => (
                    <RadioOption
                      key={season}
                      name="season"
                      value={season}
                      checked={preferences.season === season}
                      label={season}
                      onChange={() => update({ season: season as Season })}
                    />
                  ))}
                </div>
              </fieldset>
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
              Profile is a soft preference.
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
                      maxPricePhp: event.target.checked
                        ? null
                        : options.priceMax,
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
                <label
                  htmlFor="budget-range"
                  className="sr-only"
                >
                  Maximum price
                </label>
                <input
                  id="budget-range"
                  type="range"
                  min={options.priceMin}
                  max={options.priceMax}
                  step={100}
                  value={budgetValue}
                  disabled={noLimit}
                  onChange={(event) =>
                    update({ maxPricePhp: Number(event.target.value) })
                  }
                  className="h-2 w-full cursor-pointer appearance-none rounded-full bg-white/15 accent-champagne disabled:cursor-not-allowed disabled:opacity-40"
                />
                <div className="mt-1 flex justify-between text-[10px] uppercase tracking-[0.16em] text-bone/40">
                  <span>{formatPrice(options.priceMin)}</span>
                  <span>{formatPrice(options.priceMax)}</span>
                </div>
              </div>

              <div className="mt-4 flex flex-wrap gap-2">
                {[10_000, 15_000, 20_000]
                  .filter(
                    (value) =>
                      value >= options.priceMin && value <= options.priceMax
                  )
                  .map((value) => (
                    <button
                      key={value}
                      type="button"
                      onClick={() => update({ maxPricePhp: value })}
                      aria-pressed={!noLimit && preferences.maxPricePhp === value}
                      className={`rounded-full border px-3 py-1.5 text-[11px] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne ${
                        !noLimit && preferences.maxPricePhp === value
                          ? "border-champagne bg-champagne text-ink"
                          : "border-white/15 text-bone/60 hover:border-white/35 hover:text-bone"
                      }`}
                    >
                      Up to {formatPrice(value)}
                    </button>
                  ))}
              </div>
            </div>

            <fieldset className="mt-7">
              <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
                Audience
              </legend>
              <div className="grid gap-1 sm:grid-cols-2">
                {AUDIENCE_PREFERENCE_VALUES.map((value) => (
                  <RadioOption
                    key={value}
                    name="audience"
                    value={value}
                    checked={preferences.audience === value}
                    label={AUDIENCE_LABELS[value]}
                    onChange={() =>
                      update({ audience: value as AudiencePreference })
                    }
                  />
                ))}
              </div>
            </fieldset>

            <div className="mt-7 rounded-2xl border border-champagne/20 bg-champagne/[0.04] p-5">
              <h3 className="text-[10px] uppercase tracking-[0.24em] text-champagne/80">
                Your brief
              </h3>
              <dl className="mt-3 grid gap-3 text-xs sm:grid-cols-2">
                <div>
                  <dt className="text-bone/40">Loved</dt>
                  <dd className="mt-0.5 text-bone/75">
                    {[
                      ...preferences.lovedFamilies,
                      ...collapseFeaturedNoteLabels(
                        preferences.lovedNotes.map((slug) => ({
                          slug,
                          name: noteBySlug.get(slug)?.name ?? slug,
                        }))
                      ).map((note) => note.label),
                    ].join(" · ") || "Nothing selected yet"}
                  </dd>
                </div>
                <div>
                  <dt className="text-bone/40">Must include</dt>
                  <dd className="mt-0.5 text-bone/75">
                    {mustHaveCount === 0
                      ? "None"
                      : [
                          ...preferences.mustHaveFamilies,
                          ...preferences.mustHaveNotes.map(
                            (slug) => noteBySlug.get(slug)?.name ?? slug
                          ),
                        ].join(" · ")}
                  </dd>
                </div>
                <div>
                  <dt className="text-bone/40">Avoiding</dt>
                  <dd className="mt-0.5 text-bone/75">
                    {preferences.avoidedFamilies.length +
                      preferences.avoidedNotes.length ===
                    0
                      ? "Nothing"
                      : `${preferences.avoidedFamilies.length} ${
                          preferences.avoidedFamilies.length === 1
                            ? "family"
                            : "families"
                        }, ${preferences.avoidedNotes.length} ${
                          preferences.avoidedNotes.length === 1
                            ? "note"
                            : "notes"
                        }`}
                  </dd>
                </div>
                <div>
                  <dt className="text-bone/40">Occasion / season</dt>
                  <dd className="mt-0.5 text-bone/75">
                    {preferences.occasion ?? "Any occasion"} ·{" "}
                    {preferences.season ?? "Any season"}
                  </dd>
                </div>
                <div>
                  <dt className="text-bone/40">Budget</dt>
                  <dd className="mt-0.5 text-bone/75">
                    {noLimit
                      ? "No limit"
                      : `Up to ${formatPrice(budgetValue)}`}
                  </dd>
                </div>
                <div>
                  <dt className="text-bone/40">Audience</dt>
                  <dd className="mt-0.5 text-bone/75">
                    {AUDIENCE_LABELS[preferences.audience]}
                  </dd>
                </div>
              </dl>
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
            disabled={!canContinue}
            className="h-11 rounded-full bg-champagne px-6 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-35"
          >
            {isLast ? "See my matches" : "Continue"}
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
