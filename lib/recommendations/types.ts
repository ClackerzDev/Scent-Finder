/**
 * Recommendation types shared by the API, the scorer, and the match UI.
 *
 * This module is dependency-free (no database, no `server-only`, no Node APIs).
 * The client imports the response and preference types; the server imports the
 * same shapes when it builds the response.
 */

import type {
  Audience,
  NoteFamily,
  NoteLayer,
  Occasion,
  SeasonCode,
} from "../catalog/types";

export type SeasonPreference = "any" | "warm" | "cool";

export type LongevityPreference =
  | "any"
  | "moderate"
  | "long"
  | "very-long";

export type SillagePreference = "any" | "intimate" | "moderate" | "strong";

export type AudiencePreference = "any" | Audience;

/**
 * Validated preference payload.
 *
 * Note fields are note slugs, never database ids: slugs survive reseeding and
 * are stable across PGlite and Neon branches.
 */
export interface RecommendationPreferences {
  loveNotes: string[];
  likeNotes: string[];
  avoidNotes: string[];
  allergyNotes: string[];
  requiredNotes: string[];
  families: NoteFamily[];
  occasions: Occasion[];
  season: SeasonPreference;
  budgetPhp?: number;
  audience: AudiencePreference;
  strictAudience: boolean;
  longevity: LongevityPreference;
  sillage: SillagePreference;
}

export interface CandidateNote {
  slug: string;
  name: string;
  layer: NoteLayer;
  strength: number;
  isDominant: boolean;
}

export interface CandidateFamily {
  name: NoteFamily;
  weight: number;
}

/** A published catalog row with every field the scorer needs. */
export interface RecommendationCandidate {
  id: number;
  slug: string;
  name: string;
  brand: string;
  concentration: string;
  audience: Audience;
  pricePhp: number;
  priceUpdatedAt: string;
  description: string;
  season: string;
  seasonCode: SeasonCode;
  longevity: string;
  longevityLevel: number;
  sillage: string;
  sillageLevel: number;
  occasions: Occasion[];
  families: CandidateFamily[];
  notes: CandidateNote[];
}

export interface RecommendationOptionNote {
  slug: string;
  name: string;
  families: NoteFamily[];
  /** Search aliases from `note_aliases`, e.g. "Vanille" for Vanilla. */
  aliases: string[];
}

export interface RecommendationOptions {
  notes: RecommendationOptionNote[];
  families: NoteFamily[];
  occasions: Occasion[];
  fragranceCount: number;
  /** Lowest and highest published bottle price, used by the budget control. */
  priceMin: number;
  priceMax: number;
}

export type NoteMatchKind = "love" | "like" | "required";

export interface MatchedNote extends CandidateNote {
  kind: NoteMatchKind;
}

export type ExclusionReason = "allergy" | "required" | "budget" | "audience";

export interface ExclusionSummary {
  allergy: number;
  required: number;
  budget: number;
  audience: number;
  total: number;
}

export interface RecommendationMatch {
  fragrance: RecommendationCandidate;
  matchPercent: number;
  reasons: string[];
  matchedNotes: MatchedNote[];
  avoidedNotes: CandidateNote[];
}

export interface RecommendationResponse {
  algorithmVersion: string;
  results: RecommendationMatch[];
  excluded: ExclusionSummary;
  totalCandidates: number;
}
