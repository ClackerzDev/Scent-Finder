/**
 * Catalog types shared by server and client code.
 *
 * This module is deliberately dependency-free: no database, no `server-only`,
 * no Node APIs. Client components import these types; the DAL imports them too.
 */

export type Occasion = "Daily" | "Office" | "Night Out" | "Formal";

export type NoteFamily =
  | "Fresh"
  | "Warm/Sweet"
  | "Floral"
  | "Woody/Musky"
  | "Oud";

export type Audience = "masculine" | "feminine" | "unisex";

/**
 * Runtime value lists for the closed vocabularies. The preference Zod schemas use
 * these tuples; the finder and detail pages keep using the plain arrays below.
 */
export const AUDIENCE_VALUES = [
  "masculine",
  "feminine",
  "unisex",
] as const;

export const OCCASION_VALUES = [
  "Daily",
  "Office",
  "Night Out",
  "Formal",
] as const;

export const NOTE_FAMILY_VALUES = [
  "Fresh",
  "Warm/Sweet",
  "Floral",
  "Woody/Musky",
  "Oud",
] as const;

/** Display strings stored in `fragrances.season`; scoring uses `SeasonCode`. */
export const SEASON_VALUES = [
  "Warm weather",
  "Cool weather",
  "All season",
] as const;

export type Season = (typeof SEASON_VALUES)[number];

export type NoteLayer = "top" | "heart" | "base";

/** Normalized season bucket used by scoring. The display string stays separate. */
export type SeasonCode = "all" | "warm" | "cool";

export const SEASON_CODES: SeasonCode[] = ["all", "warm", "cool"];

export const OCCASIONS: ("All" | Occasion)[] = [
  "All",
  "Daily",
  "Office",
  "Night Out",
  "Formal",
];

export const NOTE_FAMILIES: NoteFamily[] = [
  "Fresh",
  "Warm/Sweet",
  "Floral",
  "Woody/Musky",
  "Oud",
];

/** A row in the finder grid. Serializable, so it can cross the RSC boundary. */
export interface CatalogFragrance {
  id: number;
  slug: string;
  name: string;
  brand: string;
  concentration: string;
  audience: Audience;
  pricePhp: number;
  priceUpdatedAt: string;
  /** First entry is the primary occasion shown on the card. */
  occasions: Occasion[];
  /** First entry is the dominant family. */
  families: NoteFamily[];
  noteCount: number;
  allNotes: string[];
  /** Precomputed lowercase haystack: name, brand, note names, aliases. */
  searchText: string;
  description: string;
}

/** Everything the detail page needs. */
export interface FragranceDetail extends CatalogFragrance {
  season: string;
  seasonCode: SeasonCode;
  longevity: string;
  longevityLevel: number;
  sillage: string;
  sillageLevel: number;
  notes: Record<NoteLayer, string[]>;
  dominantNotes: string[];
}

export interface CatalogStats {
  fragranceCount: number;
  noteCount: number;
  familyCount: number;
}
