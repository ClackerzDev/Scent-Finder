import type { RecommendationPreferences } from "./types";

/**
 * Order-insensitive equality for canonical preference briefs.
 *
 * The form preserves the order the user selected items, while saved briefs are
 * stored relationally and reconstructed in canonical catalog order. Comparing
 * them as sets lets the account UI tell "same brief" from "different brief"
 * without prompting to overwrite identical answers.
 */

function sameSelection<T extends string>(
  left: readonly T[],
  right: readonly T[]
): boolean {
  if (left.length !== right.length) return false;
  const sortedLeft = [...left].sort();
  const sortedRight = [...right].sort();
  return sortedLeft.every((value, index) => value === sortedRight[index]);
}

export function preferencesEqual(
  left: RecommendationPreferences,
  right: RecommendationPreferences
): boolean {
  return (
    sameSelection(left.loveNotes, right.loveNotes) &&
    sameSelection(left.likeNotes, right.likeNotes) &&
    sameSelection(left.avoidNotes, right.avoidNotes) &&
    sameSelection(left.requiredNotes, right.requiredNotes) &&
    sameSelection(left.families, right.families) &&
    sameSelection(left.avoidFamilies, right.avoidFamilies) &&
    sameSelection(left.requiredFamilies, right.requiredFamilies) &&
    sameSelection(left.occasions, right.occasions) &&
    left.season === right.season &&
    (left.budgetPhp ?? null) === (right.budgetPhp ?? null) &&
    left.audience === right.audience &&
    left.strictAudience === right.strictAudience &&
    left.longevity === right.longevity &&
    left.sillage === right.sillage
  );
}
