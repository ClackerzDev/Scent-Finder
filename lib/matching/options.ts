/**
 * Turn the cached match catalog into the small, serializable payload the quiz
 * needs. Only notes that appear in at least one published fragrance are offered,
 * so every pick can actually affect a result.
 */

import {
  NOTE_FAMILIES,
  OCCASION_VALUES,
  SEASON_VALUES,
  type NoteFamily,
} from "../catalog/types";
import type { MatchFragrance, QuizNoteOption, QuizOptions } from "./types";

export function buildQuizOptions(fragrances: readonly MatchFragrance[]): QuizOptions {
  const notesBySlug = new Map<
    string,
    { name: string; families: Set<NoteFamily>; aliases: Set<string> }
  >();

  for (const fragrance of fragrances) {
    for (const note of fragrance.notes) {
      const existing = notesBySlug.get(note.slug);
      if (existing) {
        for (const family of note.families) existing.families.add(family);
        for (const alias of note.aliases) existing.aliases.add(alias);
      } else {
        notesBySlug.set(note.slug, {
          name: note.name,
          families: new Set(note.families),
          aliases: new Set(note.aliases),
        });
      }
    }
  }

  const notes: QuizNoteOption[] = [...notesBySlug.entries()]
    .map(([slug, value]) => ({
      slug,
      name: value.name,
      families: NOTE_FAMILIES.filter((family) => value.families.has(family)),
      aliases: [...value.aliases].sort((a, b) => a.localeCompare(b)),
    }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.slug.localeCompare(b.slug));

  const prices = fragrances.map((fragrance) => fragrance.pricePhp);

  return {
    notes,
    families: NOTE_FAMILIES,
    occasions: OCCASION_VALUES,
    seasons: SEASON_VALUES,
    priceMin: prices.length > 0 ? Math.min(...prices) : 0,
    priceMax: prices.length > 0 ? Math.max(...prices) : 0,
  };
}
