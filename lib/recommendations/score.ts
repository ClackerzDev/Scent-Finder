import type { NoteFamily } from "../catalog/types";
import { formatPrice } from "../config";
import {
  FEEDBACK_ADJUSTMENT_VERSION,
  feedbackScoreAdjustment,
  type FeedbackRankingInput,
} from "../feedback/types";
import type {
  CandidateNote,
  ExclusionReason,
  ExclusionSummary,
  MatchedNote,
  RecommendationCandidate,
  RecommendationMatch,
  RecommendationPreferences,
  RecommendationResponse,
} from "./types";

/**
 * Rules-based scorer, version 2.
 *
 * Design rules:
 * - Hard filters: avoided notes or families, missing required notes or
 *   families, over-budget candidates, and (optionally) a strict audience
 *   mismatch. Hard filters run before any scoring.
 * - Every score is a weighted average over the dimensions the user actually
 *   answered. Unanswered dimensions are omitted rather than scored as zero, so a
 *   short questionnaire is not punished for what it did not ask.
 * - All input is already validated. This module is pure, synchronous, and has no
 *   database or framework imports, which keeps it easy to test and reason about.
 *
 * Deliberately no machine learning yet. If you change weights or rules, bump
 * ALGORITHM_VERSION and update the tests, so stored feedback can be compared
 * across versions later.
 */

export const ALGORITHM_VERSION = "rules-v2";
export const MAX_MATCHES = 10;
export const MAX_MATCH_PERCENT = 99;
/** Hide noise: a result must clear this bar to appear in the shortlist. */
export const MIN_MATCH_PERCENT = 20;

const MAX_STRENGTH = 5;
const DOMINANT_BONUS = 1.25;

const NOTE_POINTS = {
  love: 3,
  required: 2.6,
  like: 1.6,
} as const;

const WEIGHTS = {
  notes: 0.42,
  families: 0.16,
  occasions: 0.12,
  season: 0.07,
  longevity: 0.05,
  sillage: 0.06,
} as const;

const LONGEVITY_TARGET: Record<
  Exclude<RecommendationPreferences["longevity"], "any">,
  number
> = {
  moderate: 2,
  long: 3,
  "very-long": 4,
};

const SILLAGE_TARGET: Record<
  Exclude<RecommendationPreferences["sillage"], "any">,
  number
> = {
  intimate: 2,
  moderate: 3,
  strong: 4,
};

const SEASON_LABEL: Record<"warm" | "cool", string> = {
  warm: "warm",
  cool: "cool",
};

interface Dimension {
  weight: number;
  score: number;
}

function noteStrengthFactor(note: CandidateNote): number {
  const strength = Math.min(Math.max(note.strength, 1), MAX_STRENGTH);
  return (strength / MAX_STRENGTH) * (note.isDominant ? DOMINANT_BONUS : 1);
}

function formatList(values: string[]): string {
  if (values.length === 0) return "";
  if (values.length === 1) return values[0];
  if (values.length === 2) return `${values[0]} and ${values[1]}`;
  return `${values.slice(0, -1).join(", ")}, and ${values[values.length - 1]}`;
}

function noteMatches(
  candidate: RecommendationCandidate,
  slugs: string[]
): CandidateNote[] {
  if (slugs.length === 0) return [];
  const wanted = new Set(slugs);
  return candidate.notes.filter((note) => wanted.has(note.slug));
}

function exclusionReasons(
  candidate: RecommendationCandidate,
  preferences: RecommendationPreferences
): ExclusionReason[] {
  const reasons: ExclusionReason[] = [];

  const avoidedNote =
    preferences.avoidNotes.length > 0 &&
    noteMatches(candidate, preferences.avoidNotes).length > 0;
  const avoidedFamily =
    preferences.avoidFamilies.length > 0 &&
    candidate.families.some((family) =>
      preferences.avoidFamilies.includes(family.name)
    );
  if (avoidedNote || avoidedFamily) {
    reasons.push("avoid");
  }

  const missingNote = preferences.requiredNotes.some(
    (slug) => !candidate.notes.some((note) => note.slug === slug)
  );
  const missingFamily = preferences.requiredFamilies.some(
    (family) => !candidate.families.some((entry) => entry.name === family)
  );
  if (missingNote || missingFamily) {
    reasons.push("required");
  }

  if (
    preferences.budgetPhp !== undefined &&
    candidate.pricePhp > preferences.budgetPhp
  ) {
    reasons.push("budget");
  }

  if (
    preferences.strictAudience &&
    preferences.audience !== "any" &&
    candidate.audience !== preferences.audience &&
    candidate.audience !== "unisex"
  ) {
    reasons.push("audience");
  }

  return reasons;
}

function seasonScore(
  candidate: RecommendationCandidate,
  season: RecommendationPreferences["season"]
): number | null {
  if (season === "any") return null;
  if (candidate.seasonCode === season) return 1;
  if (candidate.seasonCode === "all") return 0.65;
  return 0;
}

function familyScore(
  candidate: RecommendationCandidate,
  families: NoteFamily[]
): number | null {
  if (families.length === 0) return null;

  const wanted = new Set(families);
  const matched = candidate.families.filter((family) =>
    wanted.has(family.name)
  );
  if (matched.length === 0) return 0;

  const totalWeight = candidate.families.reduce(
    (sum, family) => sum + family.weight,
    0
  );
  const weightFraction =
    totalWeight > 0
      ? matched.reduce((sum, family) => sum + family.weight, 0) / totalWeight
      : 0;
  const presenceFraction = matched.length / families.length;

  return 0.65 * weightFraction + 0.35 * presenceFraction;
}

function occasionScore(
  candidate: RecommendationCandidate,
  occasions: RecommendationPreferences["occasions"]
): number | null {
  if (occasions.length === 0) return null;

  const ordered = candidate.occasions;
  let total = 0;
  for (const occasion of occasions) {
    const index = ordered.indexOf(occasion);
    if (index === -1) continue;
    total += index === 0 ? 1 : 0.85;
  }
  return total / occasions.length;
}

function performanceScore(level: number, target: number): number {
  return Math.max(0, 1 - Math.abs(level - target) / 2.5);
}

function buildReasons(
  candidate: RecommendationCandidate,
  preferences: RecommendationPreferences,
  breakdown: {
    love: CandidateNote[];
    required: CandidateNote[];
    requiredFamilies: NoteFamily[];
    like: CandidateNote[];
    season: number | null;
    family: number | null;
    occasion: number | null;
    longevity: number | null;
    sillage: number | null;
    matchedFamilies: NoteFamily[];
    matchedOccasions: string[];
  }
): string[] {
  const reasons: string[] = [];

  if (breakdown.love.length > 0) {
    const top = [...breakdown.love].sort(
      (a, b) => b.strength - a.strength || a.name.localeCompare(b.name)
    );
    const names = top.slice(0, 3).map((note) => note.name);
    const lead = top[0];
    if (names.length === 1) {
      reasons.push(
        lead.isDominant
          ? `${names[0]} is one of your favourite notes and leads this blend.`
          : `${names[0]} is one of your favourite notes.`
      );
    } else {
      reasons.push(
        `Hits ${names.length} notes you love, including ${formatList(names.slice(0, 2))}.`
      );
    }
  }

  if (breakdown.required.length > 0) {
    reasons.push(
      `Includes your required note${breakdown.required.length > 1 ? "s" : ""}: ${formatList(
        breakdown.required.map((note) => note.name)
      )}.`
    );
  }

  if (breakdown.requiredFamilies.length > 0) {
    reasons.push(
      `Includes your required famil${breakdown.requiredFamilies.length === 1 ? "y" : "ies"}: ${formatList(
        breakdown.requiredFamilies
      )}.`
    );
  }

  if (preferences.budgetPhp !== undefined) {
    reasons.push(
      `At ${formatPrice(candidate.pricePhp)}, inside your ${formatPrice(preferences.budgetPhp)} budget.`
    );
  }

  if (breakdown.like.length > 0) {
    reasons.push(
      `Also features ${formatList(
        breakdown.like.slice(0, 3).map((note) => note.name)
      )}, which you like.`
    );
  }

  if (breakdown.family !== null && breakdown.family >= 0.5) {
    reasons.push(
      `${formatList(breakdown.matchedFamilies)} ${breakdown.matchedFamilies.length === 1 ? "is a family" : "are families"} you picked.`
    );
  }

  if (breakdown.occasion !== null && breakdown.matchedOccasions.length > 0) {
    reasons.push(
      `Fits ${formatList(breakdown.matchedOccasions)} wear.`
    );
  }

  if (breakdown.season !== null) {
    const season = preferences.season as "warm" | "cool";
    if (candidate.seasonCode === season) {
      reasons.push(`Made for ${SEASON_LABEL[season]} weather.`);
    } else if (candidate.seasonCode === "all") {
      reasons.push(
        `All-season, so it still works in ${SEASON_LABEL[season]} weather.`
      );
    }
  }

  if (
    breakdown.longevity !== null &&
    breakdown.longevity >= 0.6 &&
    preferences.longevity !== "any"
  ) {
    reasons.push(
      `${candidate.longevity} — close to the wear time you asked for.`
    );
  }

  if (
    breakdown.sillage !== null &&
    breakdown.sillage >= 0.6 &&
    preferences.sillage !== "any"
  ) {
    reasons.push(
      `${candidate.sillage} projection — close to your preference.`
    );
  }

  // Keep the card readable. Required-family, required-note, and budget
  // reasons are built first, so trimming cannot hide why a hard filter passed.
  if (reasons.length === 0) {
    reasons.push("Closest overall fit for the preferences you shared.");
  }
  return reasons.slice(0, 6);
}

export function recommend(
  candidates: RecommendationCandidate[],
  preferences: RecommendationPreferences,
  feedbackByFragranceId?: ReadonlyMap<number, FeedbackRankingInput>
): RecommendationResponse {
  const excluded: ExclusionSummary = {
    avoid: 0,
    required: 0,
    budget: 0,
    audience: 0,
    total: 0,
  };
  const hasFeedback =
    feedbackByFragranceId !== undefined && feedbackByFragranceId.size > 0;

  const scored: RecommendationMatch[] = [];
  const sortKeys = new Map<string, number[]>();

  for (const candidate of candidates) {
    const exclusions = exclusionReasons(candidate, preferences);
    if (exclusions.length > 0) {
      for (const reason of exclusions) excluded[reason] += 1;
      excluded.total += 1;
      continue;
    }

    const dimensions: Dimension[] = [];

    const love = noteMatches(candidate, preferences.loveNotes);
    const required = noteMatches(candidate, preferences.requiredNotes);
    const like = noteMatches(candidate, preferences.likeNotes);

    const notePreferenceCount =
      preferences.loveNotes.length +
      preferences.requiredNotes.length +
      preferences.likeNotes.length;
    if (notePreferenceCount > 0) {
      const earned =
        love.reduce(
          (sum, note) => sum + NOTE_POINTS.love * noteStrengthFactor(note),
          0
        ) +
        required.reduce(
          (sum, note) =>
            sum + NOTE_POINTS.required * noteStrengthFactor(note),
          0
        ) +
        like.reduce(
          (sum, note) => sum + NOTE_POINTS.like * noteStrengthFactor(note),
          0
        );

      // Every requested note counts toward the denominator, so a partial hit
      // cannot reach a perfect note score.
      const possible =
        preferences.loveNotes.length * NOTE_POINTS.love +
        preferences.requiredNotes.length * NOTE_POINTS.required +
        preferences.likeNotes.length * NOTE_POINTS.like;

      dimensions.push({
        weight: WEIGHTS.notes,
        score: Math.min(1, earned / possible),
      });
    }

    const family = familyScore(candidate, preferences.families);
    if (family !== null) {
      dimensions.push({ weight: WEIGHTS.families, score: family });
    }

    const occasion = occasionScore(candidate, preferences.occasions);
    if (occasion !== null) {
      dimensions.push({ weight: WEIGHTS.occasions, score: occasion });
    }

    const season = seasonScore(candidate, preferences.season);
    if (season !== null) {
      dimensions.push({ weight: WEIGHTS.season, score: season });
    }

    let longevity: number | null = null;
    if (preferences.longevity !== "any") {
      longevity = performanceScore(
        candidate.longevityLevel,
        LONGEVITY_TARGET[preferences.longevity]
      );
      dimensions.push({ weight: WEIGHTS.longevity, score: longevity });
    }

    let sillage: number | null = null;
    if (preferences.sillage !== "any") {
      sillage = performanceScore(
        candidate.sillageLevel,
        SILLAGE_TARGET[preferences.sillage]
      );
      dimensions.push({ weight: WEIGHTS.sillage, score: sillage });
    }

    const totalWeight = dimensions.reduce(
      (sum, dimension) => sum + dimension.weight,
      0
    );
    const raw =
      totalWeight > 0
        ? dimensions.reduce(
            (sum, dimension) => sum + dimension.weight * dimension.score,
            0
          ) / totalWeight
        : 0;

    // Feedback is layered on top of the unchanged rules-v2 percentage and
    // applied before the 99% cap, 20% floor, sorting, and 10-result limit.
    const feedback = feedbackByFragranceId?.get(candidate.id);
    const adjustment = feedback ? feedbackScoreAdjustment(feedback) : 0;
    const matchPercent = Math.max(
      0,
      Math.min(MAX_MATCH_PERCENT, Math.round(raw * 100) + adjustment)
    );

    const wantedFamilies = new Set(preferences.families);
    const matchedFamilies = candidate.families
      .filter((entry) => wantedFamilies.has(entry.name))
      .map((entry) => entry.name);
    const requiredFamilies = candidate.families
      .filter((entry) => preferences.requiredFamilies.includes(entry.name))
      .map((entry) => entry.name);
    const matchedOccasions = candidate.occasions.filter((entry) =>
      preferences.occasions.includes(entry)
    );

    const reasons = buildReasons(candidate, preferences, {
      love,
      required,
      requiredFamilies,
      like,
      season,
      family,
      occasion,
      longevity,
      sillage,
      matchedFamilies,
      matchedOccasions,
    });

    const matchedNotes: MatchedNote[] = [
      ...love.map((note) => ({ ...note, kind: "love" as const })),
      ...required.map((note) => ({ ...note, kind: "required" as const })),
      ...like.map((note) => ({ ...note, kind: "like" as const })),
    ].sort(
      (a, b) =>
        b.strength - a.strength ||
        (a.isDominant === b.isDominant ? 0 : a.isDominant ? -1 : 1) ||
        a.name.localeCompare(b.name)
    );

    scored.push({
      fragrance: candidate,
      matchPercent,
      reasons,
      matchedNotes,
    });
    sortKeys.set(candidate.slug, [
      matchPercent,
      love.length,
      candidate.notes.filter((note) => note.isDominant).length,
      -candidate.pricePhp,
    ]);
  }

  scored.sort((a, b) => {
    const left = sortKeys.get(a.fragrance.slug) ?? [];
    const right = sortKeys.get(b.fragrance.slug) ?? [];
    for (let index = 0; index < left.length; index += 1) {
      if (left[index] !== right[index]) {
        return right[index] - left[index];
      }
    }
    return a.fragrance.name.localeCompare(b.fragrance.name);
  });

  return {
    algorithmVersion: ALGORITHM_VERSION,
    results: scored
      .filter((match) => match.matchPercent >= MIN_MATCH_PERCENT)
      .slice(0, MAX_MATCHES),
    excluded,
    totalCandidates: candidates.length,
    ...(hasFeedback
      ? {
          feedbackApplied: true,
          feedbackAdjustmentVersion: FEEDBACK_ADJUSTMENT_VERSION,
        }
      : {}),
  };
}
