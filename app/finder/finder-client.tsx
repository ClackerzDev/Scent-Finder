"use client";

import { useState } from "react";
import Link from "next/link";
import {
  NOTE_FAMILIES,
  OCCASIONS,
  type CatalogFragrance,
  type NoteFamily,
  type Occasion,
} from "@/lib/catalog/types";
import { formatPrice } from "@/lib/config";

type SortMode = "best" | "name" | "brand";

const CARD_GLOWS = [
  "radial-gradient(circle at 82% 0%, rgba(201,185,154,0.16), transparent 62%)",
  "radial-gradient(circle at 78% 0%, rgba(244,242,238,0.09), transparent 60%)",
  "radial-gradient(circle at 85% 0%, rgba(201,185,154,0.12), transparent 64%)",
  "radial-gradient(circle at 20% 0%, rgba(201,185,154,0.11), transparent 60%)",
  "radial-gradient(circle at 70% 0%, rgba(244,242,238,0.07), transparent 62%)",
];

function SearchIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" fill="none" aria-hidden>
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

function CloseIcon() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2.5 2.5l7 7m0-7-7 7"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
}

function ChevronIcon({ className }: { className?: string }) {
  return (
    <svg
      width="12"
      height="12"
      viewBox="0 0 12 12"
      fill="none"
      aria-hidden
      className={className}
    >
      <path
        d="m2.5 4.5 3.5 3.5 3.5-3.5"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

function ArrowUpRightIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 14 14" fill="none" aria-hidden>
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

function MinusIcon() {
  return (
    <svg width="10" height="10" viewBox="0 0 12 12" fill="none" aria-hidden>
      <path
        d="M2.5 6h7"
        stroke="currentColor"
        strokeWidth="1.7"
        strokeLinecap="round"
      />
    </svg>
  );
}

function FilterPanel({
  nameSuffix,
  selectedOccasion,
  onOccasion,
  includedNotes,
  excludedNotes,
  onToggleInclude,
  onToggleExclude,
}: {
  nameSuffix: string;
  selectedOccasion: "All" | Occasion;
  onOccasion: (occasion: "All" | Occasion) => void;
  includedNotes: NoteFamily[];
  excludedNotes: NoteFamily[];
  onToggleInclude: (note: NoteFamily) => void;
  onToggleExclude: (note: NoteFamily) => void;
}) {
  return (
    <div className="space-y-7">
      <fieldset>
        <legend className="mb-3 text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Occasion
        </legend>
        <div className="space-y-1">
          {OCCASIONS.map((occasion) => {
            const checked = selectedOccasion === occasion;
            return (
              <label
                key={occasion}
                className="group flex cursor-pointer items-center gap-3 rounded-lg py-2 text-sm text-bone/65 transition hover:text-bone"
              >
                <input
                  type="radio"
                  name={`occasion-${nameSuffix}`}
                  value={occasion}
                  checked={checked}
                  onChange={() => onOccasion(occasion)}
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
                {occasion === "All" ? "All occasions" : occasion}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="border-t border-white/[0.07] pt-6">
        <legend className="mb-1 text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Must include
        </legend>
        <p className="mb-3 text-[11px] leading-relaxed text-bone/55">
          Every family you pick has to be present.
        </p>
        <div className="space-y-1">
          {NOTE_FAMILIES.map((note) => {
            const checked = includedNotes.includes(note);
            return (
              <label
                key={note}
                className="group flex cursor-pointer items-center gap-3 rounded-lg py-2 text-sm text-bone/65 transition hover:text-bone"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleInclude(note)}
                  className="peer sr-only"
                />
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border text-ink transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-champagne ${
                    checked
                      ? "border-champagne bg-champagne"
                      : "border-white/25 group-hover:border-white/45"
                  }`}
                >
                  {checked ? <CheckIcon /> : null}
                </span>
                {note}
              </label>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="border-t border-white/[0.07] pt-6">
        <legend className="mb-1 text-[10px] uppercase tracking-[0.26em] text-bone/55">
          Avoid
        </legend>
        <p className="mb-3 text-[11px] leading-relaxed text-bone/55">
          Hard filter. Nothing with these surfaces.
        </p>
        <div className="space-y-1">
          {NOTE_FAMILIES.map((note) => {
            const checked = excludedNotes.includes(note);
            return (
              <label
                key={note}
                className="group flex cursor-pointer items-center gap-3 rounded-lg py-2 text-sm text-bone/65 transition hover:text-bone"
              >
                <input
                  type="checkbox"
                  checked={checked}
                  onChange={() => onToggleExclude(note)}
                  className="peer sr-only"
                />
                <span
                  className={`flex h-4 w-4 shrink-0 items-center justify-center rounded-[4px] border text-ink transition peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-champagne ${
                    checked
                      ? "border-bone/70 bg-bone/80"
                      : "border-white/25 group-hover:border-white/45"
                  }`}
                >
                  {checked ? <MinusIcon /> : null}
                </span>
                {note}
              </label>
            );
          })}
        </div>
      </fieldset>
    </div>
  );
}

function ScentCard({ scent, index }: { scent: CatalogFragrance; index: number }) {
  return (
    <Link
      href={`/scent/${scent.slug}`}
      className="group relative flex w-full min-h-[18rem] flex-col overflow-hidden rounded-2xl border border-white/10 bg-white/[0.025] p-5 transition duration-300 hover:-translate-y-0.5 hover:border-champagne/40 hover:bg-white/[0.04] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
    >
      <span
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-20 h-52 w-52 rounded-full blur-2xl"
        style={{ background: CARD_GLOWS[index % CARD_GLOWS.length] }}
      />

      <div className="relative flex items-start justify-between gap-3">
        <span className="rounded-full border border-white/10 bg-ink/50 px-3 py-1 text-[9px] uppercase tracking-[0.2em] text-bone/60">
          {scent.families[0] ?? "Fragrance"}
        </span>
        <span className="flex h-8 w-8 items-center justify-center rounded-full border border-white/15 text-bone/55 transition duration-300 group-hover:border-champagne group-hover:bg-champagne group-hover:text-ink">
          <ArrowUpRightIcon />
        </span>
      </div>

      <div className="relative mt-5 flex items-start justify-between gap-4">
        <div>
          <p className="text-[10px] uppercase tracking-[0.24em] text-bone/55">
            {scent.brand}
          </p>
          <h3 className="mt-2 text-[1.35rem] font-semibold leading-[1.1] tracking-[-0.01em]">
            {scent.name}
          </h3>
          <p className="mt-1.5 text-[11px] text-bone/55">
            {scent.concentration}
          </p>
        </div>
        <span
          aria-hidden
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-sm font-semibold text-champagne"
        >
          {scent.brand.charAt(0)}
        </span>
      </div>

      <div className="relative mt-4 flex flex-wrap gap-2">
        {scent.families.map((family) => (
          <span
            key={family}
            className="whitespace-nowrap rounded-full border border-white/10 px-3 py-1 text-[10px] uppercase tracking-[0.12em] text-bone/55"
          >
            {family}
          </span>
        ))}
      </div>

      <div className="relative mt-auto border-t border-white/[0.07] pt-4">
        <div className="flex items-end justify-between gap-4">
          <div>
            <p className="text-[13px] font-semibold">
              {scent.occasions[0] ?? "All occasion"}
            </p>
            <p className="mt-0.5 text-[11px] text-bone/55">
              <span className="text-champagne">
                {formatPrice(scent.pricePhp)}
              </span>
              <span aria-hidden> · </span>
              {scent.noteCount} notes
            </p>
          </div>
          <span className="rounded-full bg-champagne px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink transition duration-300 group-hover:bg-bone">
            Details
          </span>
        </div>
      </div>
    </Link>
  );
}

export function FinderClient({
  catalog,
  noteCount,
}: {
  catalog: CatalogFragrance[];
  noteCount: number;
}) {
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedOccasion, setSelectedOccasion] = useState<"All" | Occasion>(
    "All"
  );
  const [includedNotes, setIncludedNotes] = useState<NoteFamily[]>([]);
  const [excludedNotes, setExcludedNotes] = useState<NoteFamily[]>([]);
  const [sortMode, setSortMode] = useState<SortMode>("best");

  const toggleIncludeNote = (note: NoteFamily) => {
    if (includedNotes.includes(note)) {
      setIncludedNotes(includedNotes.filter((item) => item !== note));
    } else {
      setIncludedNotes([...includedNotes, note]);
      setExcludedNotes(excludedNotes.filter((item) => item !== note));
    }
  };

  const toggleExcludeNote = (note: NoteFamily) => {
    if (excludedNotes.includes(note)) {
      setExcludedNotes(excludedNotes.filter((item) => item !== note));
    } else {
      setExcludedNotes([...excludedNotes, note]);
      setIncludedNotes(includedNotes.filter((item) => item !== note));
    }
  };

  const query = searchQuery.toLowerCase().trim();
  const filtered = catalog.filter((scent) => {
    const matchesSearch = query === "" || scent.searchText.includes(query);

    const matchesOccasion =
      selectedOccasion === "All" ||
      scent.occasions.includes(selectedOccasion);

    const matchesIncluded = includedNotes.every((note) =>
      scent.families.includes(note)
    );

    const matchesExcluded = !excludedNotes.some((note) =>
      scent.families.includes(note)
    );

    return (
      matchesSearch && matchesOccasion && matchesIncluded && matchesExcluded
    );
  });

  const results = [...filtered];
  if (sortMode === "name") {
    results.sort(
      (a, b) => a.name.localeCompare(b.name) || a.brand.localeCompare(b.brand)
    );
  } else if (sortMode === "brand") {
    results.sort(
      (a, b) => a.brand.localeCompare(b.brand) || a.name.localeCompare(b.name)
    );
  }

  const activeFilterCount =
    (query !== "" ? 1 : 0) +
    (selectedOccasion !== "All" ? 1 : 0) +
    includedNotes.length +
    excludedNotes.length;

  const resetFilters = () => {
    setSearchQuery("");
    setSelectedOccasion("All");
    setIncludedNotes([]);
    setExcludedNotes([]);
  };

  const filterProps = {
    selectedOccasion,
    onOccasion: setSelectedOccasion,
    includedNotes,
    excludedNotes,
    onToggleInclude: toggleIncludeNote,
    onToggleExclude: toggleExcludeNote,
  };

  return (
    <main>
      {/* Page header */}
      <header className="relative isolate overflow-hidden border-b border-white/[0.06]">
        <div aria-hidden className="pointer-events-none absolute inset-0 z-0">
          <div
            className="absolute -right-[12%] -top-[60%] h-[70vmin] w-[70vmin] rounded-full blur-3xl"
            style={{
              background:
                "radial-gradient(circle at 50% 50%, rgba(201,185,154,0.14), transparent 68%)",
            }}
          />
        </div>
        <div aria-hidden className="grain-layer z-10" />

        <div className="relative z-20 mx-auto w-full max-w-[1440px] px-6 py-12 md:px-10 md:py-16">
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55 md:text-[11px]">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            The finder
          </p>

          <div className="mt-6 flex flex-col justify-between gap-10 lg:flex-row lg:items-end">
            <h1 className="text-[clamp(2.9rem,6.4vw,5.2rem)] font-extrabold uppercase leading-[0.88] tracking-[-0.05em]">
              Find your
              <span className="block text-champagne">signature.</span>
            </h1>
            <div className="max-w-sm lg:pb-2">
              <p className="text-[15px] leading-[1.75] text-bone/55">
                Search the catalog, then narrow it with hard filters. Every
                result shows the notes that put it on your list.
              </p>
              <div className="mt-7 flex items-center gap-8 text-[10px] uppercase tracking-[0.22em] text-bone/55">
                <span>
                  <b className="mr-2 font-semibold text-bone">
                    {String(catalog.length).padStart(2, "0")}
                  </b>
                  fragrances
                </span>
                <span>
                  <b className="mr-2 font-semibold text-bone">
                    {String(noteCount).padStart(2, "0")}
                  </b>
                  notes
                </span>
              </div>
              <Link
                href="/submit"
                className="mt-5 inline-flex items-center gap-2 text-[10px] uppercase tracking-[0.2em] text-bone/50 underline decoration-bone/25 underline-offset-4 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
              >
                Know one we&apos;re missing? Suggest a fragrance
              </Link>
            </div>
          </div>
        </div>
      </header>

      <div className="mx-auto w-full max-w-[1440px] px-6 py-10 md:px-10 md:py-14">
        {/* Search and occasion bar */}
        <section
          aria-label="Search and filters"
          className="rounded-[1.25rem] border border-white/10 bg-white/[0.02] p-2 md:p-2.5"
        >
          <div className="flex flex-col gap-2 md:flex-row md:items-center">
            <div className="relative flex-1">
              <label htmlFor="scent-search" className="sr-only">
                Search fragrances
              </label>
              <span className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-bone/40">
                <SearchIcon />
              </span>
              <input
                id="scent-search"
                type="text"
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                placeholder="Search fragrance, house, or note…"
                className="h-12 w-full rounded-full border border-transparent bg-white/[0.03] pl-11 pr-12 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery("")}
                  aria-label="Clear search"
                  className="absolute right-2.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/10 text-bone/70 transition hover:bg-white/20 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
                >
                  <CloseIcon />
                </button>
              ) : null}
            </div>

            <div className="relative md:w-56">
              <label htmlFor="occasion" className="sr-only">
                Occasion
              </label>
              <select
                id="occasion"
                value={selectedOccasion}
                onChange={(event) =>
                  setSelectedOccasion(event.target.value as "All" | Occasion)
                }
                className="h-12 w-full appearance-none rounded-full border border-transparent bg-white/[0.03] pl-4 pr-10 text-sm text-bone/75 transition hover:bg-white/[0.05] focus:border-champagne/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
              >
                {OCCASIONS.map((occasion) => (
                  <option key={occasion} value={occasion}>
                    {occasion === "All" ? "All occasions" : occasion}
                  </option>
                ))}
              </select>
              <span className="pointer-events-none absolute right-4 top-1/2 -translate-y-1/2 text-bone/40">
                <ChevronIcon />
              </span>
            </div>

            <button
              type="button"
              onClick={resetFilters}
              disabled={activeFilterCount === 0}
              className="h-12 rounded-full border border-white/15 px-5 text-[10px] uppercase tracking-[0.2em] text-bone/65 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-35"
            >
              Reset
            </button>
          </div>
        </section>

        <div className="mt-10 grid gap-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-12">
          {/* Promo + filters rail */}
          <aside className="hidden self-start lg:block">
            <Link
              href="/#how-it-works"
              className="group relative block overflow-hidden rounded-2xl border border-white/10 bg-white/[0.03] p-6 transition hover:border-champagne/40"
            >
              <span
                aria-hidden
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    "radial-gradient(120% 120% at 100% 0%, rgba(201,185,154,0.22), transparent 62%)",
                }}
              />
              <span
                aria-hidden
                className="absolute -right-7 -top-7 h-24 w-24 rotate-12 border border-champagne/20"
              />
              <span className="relative block text-[9px] uppercase tracking-[0.28em] text-champagne/80">
                The method
              </span>
              <span className="relative mt-3 block text-[1.6rem] font-bold uppercase leading-[0.95] tracking-[-0.02em]">
                Stop guessing.
              </span>
              <span className="relative mt-3 block text-xs leading-relaxed text-bone/55">
                Filters are hard rules. Lovely notes are the only reason a scent
                makes the list.
              </span>
              <span className="relative mt-6 inline-flex items-center gap-2 rounded-full bg-champagne px-4 py-2 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink transition group-hover:bg-bone">
                How it works
                <ArrowUpRightIcon />
              </span>
            </Link>

            <div className="mt-8 border-t border-white/[0.07] pt-7">
              <div className="flex items-center justify-between">
                <h2 className="text-[11px] font-semibold uppercase tracking-[0.3em]">
                  Filters
                </h2>
                <span className="text-[10px] uppercase tracking-[0.18em] text-bone/55">
                  {activeFilterCount} active
                </span>
              </div>
              <div className="mt-6">
                <FilterPanel {...filterProps} nameSuffix="rail" />
              </div>
            </div>
          </aside>

          {/* Results */}
          <section aria-labelledby="matches-heading">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div className="flex items-center gap-4">
                <h2
                  id="matches-heading"
                  className="text-[clamp(1.7rem,3vw,2.5rem)] font-bold uppercase leading-none tracking-[-0.03em]"
                >
                  Matches
                </h2>
                <span
                  aria-live="polite"
                  className="rounded-full border border-champagne/30 bg-champagne/10 px-3 py-1 text-xs font-medium text-champagne"
                >
                  {results.length}
                </span>
              </div>

              <label className="flex items-center gap-3">
                <span className="text-[10px] uppercase tracking-[0.22em] text-bone/55">
                  Sort by
                </span>
                <span className="relative">
                  <select
                    value={sortMode}
                    onChange={(event) =>
                      setSortMode(event.target.value as SortMode)
                    }
                    className="h-9 appearance-none rounded-full border border-white/10 bg-white/[0.02] pl-4 pr-9 text-xs text-bone/75 transition hover:border-white/25 focus:border-champagne/50 focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
                  >
                    <option value="best">Best match</option>
                    <option value="name">Name A–Z</option>
                    <option value="brand">Brand A–Z</option>
                  </select>
                  <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-bone/40">
                    <ChevronIcon />
                  </span>
                </span>
              </label>
            </div>

            {/* Mobile filters */}
            <details className="group mt-6 rounded-2xl border border-white/10 bg-white/[0.02] lg:hidden">
              <summary className="flex cursor-pointer list-none items-center justify-between px-5 py-4 text-[10px] uppercase tracking-[0.24em] text-bone/70 [&::-webkit-details-marker]:hidden">
                <span className="flex items-center gap-3">
                  Filters
                  <span className="text-bone/55">({activeFilterCount})</span>
                </span>
                <ChevronIcon className="text-bone/40 transition group-open:rotate-180" />
              </summary>
              <div className="border-t border-white/[0.07] px-5 pb-5 pt-5">
                <FilterPanel {...filterProps} nameSuffix="mobile" />
              </div>
            </details>

            <div className="mt-6">
              {results.length === 0 ? (
                <div className="rounded-2xl border border-white/10 bg-white/[0.02] px-6 py-16 text-center">
                  <p className="text-[10px] uppercase tracking-[0.3em] text-champagne/80">
                    No matches
                  </p>
                  <h3 className="mx-auto mt-4 max-w-md text-xl font-semibold leading-snug">
                    Nothing in the catalog fits those exact rules.
                  </h3>
                  <p className="mx-auto mt-3 max-w-sm text-sm leading-relaxed text-bone/55">
                    Try dropping one filter. Every family in “Must include” has
                    to be present, and anything in “Avoid” is disqualifying.
                  </p>
                  <button
                    type="button"
                    onClick={resetFilters}
                    className="mt-7 rounded-full bg-champagne px-5 py-2.5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
                  >
                    Broaden filters
                  </button>
                </div>
              ) : (
                <>
                  <ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">
                    {results.map((scent, index) => (
                      <li key={scent.id} className="flex">
                        <ScentCard scent={scent} index={index} />
                      </li>
                    ))}
                  </ul>
                  <p className="mt-6 text-[11px] leading-relaxed text-bone/55">
                    Prices are indicative Philippine retail estimates for the
                    listed bottle, not quotes. Check the retailer before buying.
                  </p>
                </>
              )}
            </div>
          </section>
        </div>
      </div>
    </main>
  );
}
