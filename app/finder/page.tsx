"use client";

import { useState } from "react";
import Link from "next/link";
import {
  FRAGRANCES,
  OCCASIONS,
  NOTE_FAMILIES,
  type Occasion,
  type NoteFamily,
} from "@/data/fragrance";

export default function FinderPage() {
  // NEW: State for the search bar input
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [selectedOccasion, setSelectedOccasion] = useState<"All" | Occasion>(
    "All"
  );
  const [includedNotes, setIncludedNotes] = useState<NoteFamily[]>([]);
  const [excludedNotes, setExcludedNotes] = useState<NoteFamily[]>([]);

  const toggleIncludeNote = (note: NoteFamily) => {
    if (includedNotes.includes(note)) {
      setIncludedNotes(includedNotes.filter((n) => n !== note));
    } else {
      setIncludedNotes([...includedNotes, note]);
      setExcludedNotes(excludedNotes.filter((n) => n !== note));
    }
  };

  const toggleExcludeNote = (note: NoteFamily) => {
    if (excludedNotes.includes(note)) {
      setExcludedNotes(excludedNotes.filter((n) => n !== note));
    } else {
      setExcludedNotes([...excludedNotes, note]);
      setIncludedNotes(includedNotes.filter((n) => n !== note));
    }
  };

  const matchedFragrances = FRAGRANCES.filter((scent) => {
    // NEW: Case-insensitive check against name, brand, or individual notes
    const query = searchQuery.toLowerCase().trim();
    const matchesSearch =
      query === "" ||
      scent.name.toLowerCase().includes(query) ||
      scent.brand.toLowerCase().includes(query) ||
      scent.allNotes.some((note) => note.toLowerCase().includes(query));

    const matchesOccasion =
      selectedOccasion === "All" || scent.occasion === selectedOccasion;

    const matchesIncluded = includedNotes.every((note) =>
      scent.notes.includes(note)
    );

    const matchesExcluded = !excludedNotes.some((note) =>
      scent.notes.includes(note)
    );

    return (
      matchesSearch && matchesOccasion && matchesIncluded && matchesExcluded
    );
  });

  const resetFilters = () => {
    setSearchQuery(""); // NEW: Clear search bar on reset
    setSelectedOccasion("All");
    setIncludedNotes([]);
    setExcludedNotes([]);
  };

  return (
    <main className="p-8 max-w-5xl mx-auto">
      <Link
        href="/"
        className="text-sm text-amber-400 hover:underline inline-block mb-6"
      >
        &larr; Back to Home
      </Link>

      <div className="flex items-center justify-between mb-8">
        <div>
          <h1 className="text-3xl font-bold mb-1">Scent Finder</h1>
          <p className="text-zinc-400 text-sm">
            Search by name, house, or specific note, and narrow down with
            filters.
          </p>
        </div>
        <button
          onClick={resetFilters}
          className="text-sm text-zinc-400 hover:text-white border border-zinc-800 px-4 py-2 rounded-lg"
        >
          Reset Filters
        </button>
      </div>

      {/* NEW: Search Input Box */}
      <div className="relative mb-6">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search fragrance, brand, or note (e.g., Vanilla, Tom Ford, Pear)..."
          className="w-full px-4 py-3 pr-16 rounded-xl bg-zinc-900 border border-zinc-800 text-zinc-100 placeholder-zinc-500 focus:outline-none focus:border-amber-500 transition"
        />
        {searchQuery && (
          <button
            onClick={() => setSearchQuery("")}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-zinc-400 hover:text-white bg-zinc-800 px-2.5 py-1 rounded-md"
          >
            Clear
          </button>
        )}
      </div>

      {/* Filter Controls Box */}
      <div className="p-6 rounded-xl bg-zinc-900 border border-zinc-800 space-y-6 mb-10">
        {/* Step 1: Occasion */}
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-3">
            1. Occasion
          </h2>
          <div className="flex flex-wrap gap-2">
            {OCCASIONS.map((occ) => (
              <button
                key={occ}
                onClick={() => setSelectedOccasion(occ)}
                className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                  selectedOccasion === occ
                    ? "bg-amber-500 text-zinc-950"
                    : "bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600"
                }`}
              >
                {occ}
              </button>
            ))}
          </div>
        </div>

        {/* Step 2: Include Notes */}
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-3">
            2. Must Include Note Families
          </h2>
          <div className="flex flex-wrap gap-2">
            {NOTE_FAMILIES.map((note) => {
              const isSelected = includedNotes.includes(note);
              return (
                <button
                  key={note}
                  onClick={() => toggleIncludeNote(note)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                    isSelected
                      ? "bg-emerald-500/20 text-emerald-300 border border-emerald-500"
                      : "bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600"
                  }`}
                >
                  {isSelected ? `✓ ${note}` : `+ ${note}`}
                </button>
              );
            })}
          </div>
        </div>

        {/* Step 3: Exclude Dealbreakers */}
        <div>
          <h2 className="text-sm font-semibold uppercase tracking-wider text-zinc-400 mb-3">
            3. Exclude Dealbreaker Notes
          </h2>
          <div className="flex flex-wrap gap-2">
            {NOTE_FAMILIES.map((note) => {
              const isExcluded = excludedNotes.includes(note);
              return (
                <button
                  key={note}
                  onClick={() => toggleExcludeNote(note)}
                  className={`px-4 py-2 rounded-lg text-sm font-medium transition ${
                    isExcluded
                      ? "bg-rose-500/20 text-rose-300 border border-rose-500"
                      : "bg-zinc-950 text-zinc-300 border border-zinc-800 hover:border-zinc-600"
                  }`}
                >
                  {isExcluded ? `✕ ${note}` : `- ${note}`}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {/* Results Section */}
      <div>
        <h2 className="text-xl font-bold mb-4">
          Matches ({matchedFragrances.length})
        </h2>

        {matchedFragrances.length === 0 ? (
          <div className="p-8 text-center rounded-xl bg-zinc-900 border border-zinc-800">
            <p className="text-zinc-400 mb-4">
              No fragrances match those exact filters.
            </p>
            <button
              onClick={resetFilters}
              className="bg-amber-500 text-zinc-950 font-semibold px-4 py-2 rounded-lg text-sm"
            >
              Broaden Filters
            </button>
          </div>
        ) : (
          <div className="grid md:grid-cols-2 gap-4">
            {matchedFragrances.map((scent) => (
              <Link
                key={scent.id}
                href={`/scent/${scent.id}`}
                className="p-5 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-amber-500/50 transition flex flex-col justify-between group"
              >
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-xs uppercase tracking-wider text-amber-400">
                      {scent.brand}
                    </span>
                    <span className="text-xs px-2 py-0.5 rounded bg-zinc-800 text-zinc-300">
                      {scent.occasion}
                    </span>
                  </div>
                  <h3 className="text-lg font-bold mb-3 group-hover:text-amber-400 transition">
                    {scent.name} &rarr;
                  </h3>
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {scent.allNotes.map((n) => (
                    <span
                      key={n}
                      className="text-xs px-2.5 py-1 rounded-full bg-zinc-950 text-zinc-400 border border-zinc-800"
                    >
                      {n}
                    </span>
                  ))}
                </div>
              </Link>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}