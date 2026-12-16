/**
 * Reconcile saved preferences with the live catalog before they reach the form.
 *
 * The storage schema can validate shape but not catalog membership. This runs in
 * the browser after hydration (and is pure, so it is unit-tested): it drops
 * notes, families, or occasions that no longer exist.
 *
 * Catalog filtering happens before validation so one stale slug cannot make the
 * whole saved brief unreadable. Anything else malformed still returns null.
 */

import type { NoteFamily, Occasion } from "../catalog/types";
import { recommendationPreferencesSchema } from "./input";
import type {
  RecommendationOptions,
  RecommendationPreferences,
} from "./types";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** Keep the original value when it is not an array so the schema can reject it. */
function filterKnown(value: unknown, allowed: Set<string>): unknown {
  if (!Array.isArray(value)) return value;
  return value.filter(
    (entry): entry is string =>
      typeof entry === "string" && allowed.has(entry)
  );
}

export function sanitizePreferences(
  raw: unknown,
  options: RecommendationOptions
): RecommendationPreferences | null {
  if (!isRecord(raw)) return null;

  const knownNotes = new Set(options.notes.map((note) => note.slug));
  const knownFamilies = new Set<string>(options.families);
  const knownOccasions = new Set<string>(options.occasions);

  const loveNotes = filterKnown(raw.loveNotes, knownNotes);
  const requiredNotes = filterKnown(raw.requiredNotes, knownNotes);

  const parsed = recommendationPreferencesSchema.safeParse({
    ...raw,
    loveNotes,
    likeNotes: filterKnown(raw.likeNotes, knownNotes),
    avoidNotes: filterKnown(raw.avoidNotes, knownNotes),
    requiredNotes,
    families: filterKnown(raw.families, knownFamilies),
    avoidFamilies: filterKnown(raw.avoidFamilies, knownFamilies),
    requiredFamilies: filterKnown(raw.requiredFamilies, knownFamilies),
    occasions: filterKnown(raw.occasions, knownOccasions),
  });

  if (!parsed.success) return null;

  const maxBudget = Math.max(1, options.priceMax);
  // Budget is a hard maximum, so a stale save may only be lowered to the
  // catalog ceiling. Never raise it: that would show scents above the user's
  // stated limit.
  const budgetPhp =
    parsed.data.budgetPhp === undefined
      ? undefined
      : Math.min(parsed.data.budgetPhp, maxBudget);

  return {
    ...parsed.data,
    budgetPhp,
    families: parsed.data.families.filter((family): family is NoteFamily =>
      knownFamilies.has(family)
    ),
    avoidFamilies: parsed.data.avoidFamilies.filter(
      (family): family is NoteFamily => knownFamilies.has(family)
    ),
    requiredFamilies: parsed.data.requiredFamilies.filter(
      (family): family is NoteFamily => knownFamilies.has(family)
    ),
    occasions: parsed.data.occasions.filter((occasion): occasion is Occasion =>
      knownOccasions.has(occasion)
    ),
  };
}
