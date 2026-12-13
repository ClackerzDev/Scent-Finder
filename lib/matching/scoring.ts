/**
 * Pure, deterministic scoring for the Phase 2 quiz.
 *
 * Hard filters run first: avoided families/notes, must-have families/notes, and
 * the budget ceiling. Everything else is soft scoring across five components:
 *
 *   loved families  40 points  (weighted coverage of the curated profile)
 *   loved notes     30 points  (strength + dominant coverage)
 *   occasion        15 points  (exact match)
 *   season          10 points  (exact match; "All season" fits either weather)
 *   audience         5 points  (exact match; unisex gets partial credit)
 *
 * The percentage is normalized by the components the user actually set, so a
 * three-question quiz still produces an interpretable 0–100 score. The client
 * never sends a score; the server computes it from validated preferences.
 */

import { formatPrice } from "../config";
import type { Audience, NoteFamily } from "../catalog/types";
import type { Preferences } from "./preferences";
import type {
  MatchFragrance,
  MatchNote,
  NoteLabel,
  Recommendation,
  RecommendationResponse,
  RecommendationSummary,
} from "./types";

export const RESULT_LIMIT = 10;

export const FAMILY_POINTS = 40;
export const NOTE_POINTS = 30;
export const OCCASION_POINTS = 15;
export const SEASON_POINTS = 10;
export const AUDIENCE_POINTS = 5;

export class UnknownPreferenceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "UnknownPreferenceError";
  }
}

export interface ScoreResult {
  fragrance: MatchFragrance;
  total: number;
  activeMax: number;
  matchPercent: number;
  reasons: string[];
  matchedNotes: string[];
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/** 0.12 (strength 1, not dominant) to 1.0 (strength 5, dominant). */
function noteQuality(note: MatchNote): number {
  return 0.6 * (clamp(note.strength, 1, 5) / 5) + (note.isDominant ? 0.4 : 0);
}

function familyWeights(fragrance: MatchFragrance): Map<NoteFamily, number> {
  return new Map(
    fragrance.families.map((family) => [
      family.name,
      clamp(family.weight, 1, 5),
    ])
  );
}

function notesBySlug(fragrance: MatchFragrance): Map<string, MatchNote> {
  const map = new Map<string, MatchNote>();
  for (const note of fragrance.notes) {
    const existing = map.get(note.slug);
    if (!existing || noteQuality(note) > noteQuality(existing)) {
      map.set(note.slug, note);
    }
  }
  return map;
}

function audienceLabel(audience: Audience): string {
  return audience.charAt(0).toUpperCase() + audience.slice(1);
}

function plural(count: number, singular: string, pluralForm: string): string {
  return count === 1 ? singular : pluralForm;
}

/** Hard filters, deliberately separate from scoring so tests can target them. */
export function passesHardFilters(
  fragrance: MatchFragrance,
  preferences: Preferences
): boolean {
  const families = new Set(fragrance.families.map((family) => family.name));
  const notes = new Set(fragrance.notes.map((note) => note.slug));

  if (preferences.avoidedFamilies.some((family) => families.has(family))) {
    return false;
  }
  if (preferences.avoidedNotes.some((note) => notes.has(note))) {
    return false;
  }
  if (
    !preferences.mustHaveFamilies.every((family) => families.has(family))
  ) {
    return false;
  }
  if (!preferences.mustHaveNotes.every((note) => notes.has(note))) {
    return false;
  }
  if (
    preferences.maxPricePhp !== null &&
    fragrance.pricePhp > preferences.maxPricePhp
  ) {
    return false;
  }

  return true;
}

/** Score one fragrance. Call `passesHardFilters` first if that matters. */
export function scoreFragrance(
  fragrance: MatchFragrance,
  preferences: Preferences
): ScoreResult {
  const weights = familyWeights(fragrance);
  const noteMap = notesBySlug(fragrance);

  const presentLovedFamilies = preferences.lovedFamilies
    .filter((family) => weights.has(family))
    .sort(
      (a, b) => (weights.get(b) ?? 0) - (weights.get(a) ?? 0)
    );

  const familyCoverage =
    preferences.lovedFamilies.length > 0
      ? presentLovedFamilies.reduce(
          (sum, family) => sum + (weights.get(family) ?? 0),
          0
        ) /
        (preferences.lovedFamilies.length * 5)
      : 0;

  const matchedLovedNotes = preferences.lovedNotes
    .map((slug) => noteMap.get(slug))
    .filter((note): note is MatchNote => note !== undefined)
    .sort(
      (a, b) =>
        noteQuality(b) - noteQuality(a) || a.name.localeCompare(b.name)
    );

  const noteCoverage =
    preferences.lovedNotes.length > 0
      ? matchedLovedNotes.reduce((sum, note) => sum + noteQuality(note), 0) /
        preferences.lovedNotes.length
      : 0;

  const familyScore =
    preferences.lovedFamilies.length > 0
      ? Math.round(FAMILY_POINTS * familyCoverage)
      : 0;
  const noteScore =
    preferences.lovedNotes.length > 0
      ? Math.round(NOTE_POINTS * noteCoverage)
      : 0;

  const occasionScore =
    preferences.occasion !== null &&
    fragrance.occasions.includes(preferences.occasion)
      ? OCCASION_POINTS
      : 0;

  let seasonScore = 0;
  if (preferences.season !== null) {
    if (fragrance.season === preferences.season) {
      seasonScore = SEASON_POINTS;
    } else if (
      preferences.season !== "All season" &&
      fragrance.season === "All season"
    ) {
      seasonScore = SEASON_POINTS - 2;
    }
  }

  let audienceScore = 0;
  if (preferences.audience !== "any") {
    if (fragrance.audience === preferences.audience) {
      audienceScore = AUDIENCE_POINTS;
    } else if (fragrance.audience === "unisex") {
      audienceScore = AUDIENCE_POINTS - 2;
    }
  }

  const activeMax =
    (preferences.lovedFamilies.length > 0 ? FAMILY_POINTS : 0) +
    (preferences.lovedNotes.length > 0 ? NOTE_POINTS : 0) +
    (preferences.occasion !== null ? OCCASION_POINTS : 0) +
    (preferences.season !== null ? SEASON_POINTS : 0) +
    (preferences.audience !== "any" ? AUDIENCE_POINTS : 0);

  const total =
    familyScore + noteScore + occasionScore + seasonScore + audienceScore;
  const matchPercent =
    activeMax > 0 ? Math.min(100, Math.round((total / activeMax) * 100)) : 0;

  const reasons: string[] = [];

  if (presentLovedFamilies.length > 0) {
    reasons.push(
      `Loved ${plural(
        presentLovedFamilies.length,
        "family",
        "families"
      )} present: ${presentLovedFamilies.join(", ")}.`
    );
  }

  if (matchedLovedNotes.length > 0) {
    reasons.push(
      `Loved ${plural(
        matchedLovedNotes.length,
        "note",
        "notes"
      )} present: ${matchedLovedNotes
        .slice(0, 4)
        .map((note) => note.name)
        .join(", ")}.`
    );
  }

  const mustHaveLabels = [
    ...preferences.mustHaveFamilies,
    ...preferences.mustHaveNotes.map(
      (slug) => noteMap.get(slug)?.name ?? slug
    ),
  ];
  if (mustHaveLabels.length > 0) {
    reasons.push(`Includes your must-have ${mustHaveLabels.join(", ")}.`);
  }

  if (occasionScore > 0 && preferences.occasion !== null) {
    reasons.push(`Tagged for ${preferences.occasion}.`);
  }

  if (seasonScore > 0) {
    reasons.push(
      fragrance.season === "All season"
        ? "An all-season profile."
        : `Season fit: ${fragrance.season}.`
    );
  }

  if (audienceScore > 0 && preferences.audience !== "any") {
    reasons.push(
      fragrance.audience === "unisex"
        ? "Unisex profile, which fits any audience preference."
        : `${audienceLabel(fragrance.audience)} profile matches your preference.`
    );
  }

  if (preferences.maxPricePhp !== null) {
    reasons.push(`Within your ${formatPrice(preferences.maxPricePhp)} budget.`);
  }

  if (reasons.length === 0) {
    reasons.push(
      "Cleared your hard filters; no loved notes or families matched."
    );
  }

  return {
    fragrance,
    total,
    activeMax,
    matchPercent,
    reasons,
    matchedNotes: matchedLovedNotes.slice(0, 5).map((note) => note.name),
  };
}

function toRecommendation(score: ScoreResult): Recommendation {
  const { fragrance } = score;
  return {
    id: fragrance.id,
    slug: fragrance.slug,
    name: fragrance.name,
    brand: fragrance.brand,
    concentration: fragrance.concentration,
    audience: fragrance.audience,
    pricePhp: fragrance.pricePhp,
    priceUpdatedAt: fragrance.priceUpdatedAt,
    season: fragrance.season,
    longevity: fragrance.longevity,
    sillage: fragrance.sillage,
    occasions: [...fragrance.occasions],
    families: fragrance.families.map((family) => family.name),
    matchPercent: score.matchPercent,
    reasons: score.reasons,
    matchedNotes: score.matchedNotes,
  };
}

function noteLabels(
  preferences: Preferences,
  noteNameBySlug: Map<string, string>
): {
  lovedNotes: NoteLabel[];
  mustHaveNotes: NoteLabel[];
} {
  const toLabel = (slug: string): NoteLabel => {
    const name = noteNameBySlug.get(slug);
    if (name === undefined) {
      throw new UnknownPreferenceError(`Unknown note slug: ${slug}`);
    }
    return { slug, name };
  };

  return {
    lovedNotes: preferences.lovedNotes.map(toLabel),
    mustHaveNotes: preferences.mustHaveNotes.map(toLabel),
  };
}

function buildSummary(
  preferences: Preferences,
  noteNameBySlug: Map<string, string>
): RecommendationSummary {
  const labels = noteLabels(preferences, noteNameBySlug);
  return {
    lovedFamilies: [...preferences.lovedFamilies],
    lovedNotes: labels.lovedNotes,
    mustHaveFamilies: [...preferences.mustHaveFamilies],
    mustHaveNotes: labels.mustHaveNotes,
    avoidedFamilyCount: preferences.avoidedFamilies.length,
    avoidedNoteCount: preferences.avoidedNotes.length,
    occasion: preferences.occasion,
    season: preferences.season,
    maxPricePhp: preferences.maxPricePhp,
    audience: preferences.audience,
  };
}

/**
 * Rank the catalog. Throws `UnknownPreferenceError` if a saved preference
 * references a note that is no longer in the catalog, so the caller can ask the
 * user to retake the quiz instead of silently changing a hard filter.
 */
export function recommend(
  fragrances: readonly MatchFragrance[],
  preferences: Preferences
): RecommendationResponse {
  const noteNameBySlug = new Map<string, string>();
  for (const fragrance of fragrances) {
    for (const note of fragrance.notes) {
      if (!noteNameBySlug.has(note.slug)) {
        noteNameBySlug.set(note.slug, note.name);
      }
    }
  }

  const referencedNotes = new Set<string>([
    ...preferences.lovedNotes,
    ...preferences.mustHaveNotes,
    ...preferences.avoidedNotes,
  ]);
  for (const slug of referencedNotes) {
    if (!noteNameBySlug.has(slug)) {
      throw new UnknownPreferenceError(`Unknown note slug: ${slug}`);
    }
  }

  const scored: ScoreResult[] = [];
  let excludedCount = 0;

  for (const fragrance of fragrances) {
    if (!passesHardFilters(fragrance, preferences)) {
      excludedCount += 1;
      continue;
    }
    scored.push(scoreFragrance(fragrance, preferences));
  }

  scored.sort(
    (a, b) =>
      b.total - a.total ||
      b.matchPercent - a.matchPercent ||
      a.fragrance.name.localeCompare(b.fragrance.name) ||
      a.fragrance.brand.localeCompare(b.fragrance.brand) ||
      a.fragrance.id - b.fragrance.id
  );

  return {
    results: scored.slice(0, RESULT_LIMIT).map(toRecommendation),
    matchCount: scored.length,
    excludedCount,
    catalogCount: fragrances.length,
    limit: RESULT_LIMIT,
    summary: buildSummary(preferences, noteNameBySlug),
  };
}
