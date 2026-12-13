/**
 * Matching types shared by the scorer, the API route, and the results UI.
 *
 * Dependency-free on purpose: no database, no `server-only`, no Node APIs.
 */

import type {
  Audience,
  NoteFamily,
  NoteLayer,
  Occasion,
  Season,
} from "../catalog/types";

export type AudiencePreference = "any" | Audience;

/** A note as it appears in one fragrance. */
export interface MatchNote {
  slug: string;
  name: string;
  layer: NoteLayer;
  /** 1–5, curated in the seed. */
  strength: number;
  isDominant: boolean;
  /** Families from the note-level map; used by the quiz display. */
  families: NoteFamily[];
  /** Search aliases from `note_aliases`, e.g. "Vanille" for Vanilla. */
  aliases: string[];
}

/** A fragrance's curated family profile, ordered strongest first. */
export interface MatchFamily {
  name: NoteFamily;
  /** 1–5; the seeder assigns 5 to the first listed family. */
  weight: number;
}

/**
 * The minimum fragrance shape the scorer needs. The DAL builds this from the
 * catalog tables and caches it under the `catalog` tag.
 */
export interface MatchFragrance {
  id: number;
  slug: string;
  name: string;
  brand: string;
  concentration: string;
  audience: Audience;
  pricePhp: number;
  priceUpdatedAt: string;
  season: string;
  longevity: string;
  sillage: string;
  /** First entry is the primary occasion. */
  occasions: Occasion[];
  families: MatchFamily[];
  notes: MatchNote[];
}

/** One option in the quiz's searchable note picker. */
export interface QuizNoteOption {
  slug: string;
  name: string;
  families: NoteFamily[];
  aliases: string[];
}

/** Server-built quiz data. Serializable to the client. */
export interface QuizOptions {
  notes: QuizNoteOption[];
  families: readonly NoteFamily[];
  occasions: readonly Occasion[];
  seasons: readonly Season[];
  priceMin: number;
  priceMax: number;
}

/** A resolved note label in the preference summary. */
export interface NoteLabel {
  slug: string;
  name: string;
}

/** Echo of the validated preferences, with note names resolved. */
export interface RecommendationSummary {
  lovedFamilies: NoteFamily[];
  lovedNotes: NoteLabel[];
  mustHaveFamilies: NoteFamily[];
  mustHaveNotes: NoteLabel[];
  avoidedFamilyCount: number;
  avoidedNoteCount: number;
  occasion: Occasion | null;
  season: Season | null;
  maxPricePhp: number | null;
  audience: AudiencePreference;
}

/** One ranked fragrance returned by the API. */
export interface Recommendation {
  id: number;
  slug: string;
  name: string;
  brand: string;
  concentration: string;
  audience: Audience;
  pricePhp: number;
  priceUpdatedAt: string;
  season: string;
  longevity: string;
  sillage: string;
  occasions: Occasion[];
  families: NoteFamily[];
  /** 0–100, normalized across the preference components that were set. */
  matchPercent: number;
  /** Short, human-readable reasons; never a safety or allergy claim. */
  reasons: string[];
  /** Loved notes this fragrance actually contains, strongest first. */
  matchedNotes: string[];
}

export interface RecommendationResponse {
  results: Recommendation[];
  matchCount: number;
  excludedCount: number;
  catalogCount: number;
  limit: number;
  summary: RecommendationSummary;
}
