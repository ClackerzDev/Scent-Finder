/**
 * Beginner-facing note shortcuts for the quiz.
 *
 * The quiz used to open with the full catalog of notes. That is useful for
 * enthusiasts and overwhelming for someone new, so the first screen now offers
 * five everyday directions. Each card maps to real note slugs, which means the
 * preferences schema, storage, API, and scorer are unchanged.
 *
 * "Citrus" is a UI group: it expands to every citrus note in the curated
 * catalog. The group is collapsed back into one chip in the selected list and
 * in the results brief, so the user sees the choice they made rather than five
 * separate notes.
 *
 * This module is dependency-free and safe to import from client components.
 */

export type FeaturedNoteKey =
  | "vanilla"
  | "citrus"
  | "rose"
  | "sandalwood"
  | "oud";

export interface FeaturedNoteDefinition {
  key: FeaturedNoteKey;
  label: string;
  description: string;
  /** Note slugs in preference order; resolved against the live catalog. */
  noteSlugs: readonly string[];
}

export const FEATURED_NOTES: readonly FeaturedNoteDefinition[] = [
  {
    key: "vanilla",
    label: "Vanilla",
    description: "Warm, sweet, and creamy.",
    noteSlugs: ["vanilla"],
  },
  {
    key: "citrus",
    label: "Citrus",
    description: "Bright and tart.",
    noteSlugs: ["bergamot", "lemon", "grapefruit", "orange", "mandarin"],
  },
  {
    key: "rose",
    label: "Rose",
    description: "Soft, velvety floral.",
    noteSlugs: ["rose"],
  },
  {
    key: "sandalwood",
    label: "Sandalwood",
    description: "Creamy, dry wood.",
    noteSlugs: ["sandalwood"],
  },
  {
    key: "oud",
    label: "Oud",
    description: "Smoky, resinous, and bold.",
    noteSlugs: ["oud"],
  },
];

export interface ResolvedFeaturedNote<T extends { slug: string }> {
  key: FeaturedNoteKey;
  label: string;
  description: string;
  /** Catalog-backed members; unknown slugs are dropped. */
  notes: readonly T[];
  memberSlugs: readonly string[];
}

/** The only shape the selection helpers need. */
export interface FeaturedGroup {
  memberSlugs: readonly string[];
}

/**
 * Keep only the featured cards whose notes exist in the catalog. A card with no
 * surviving members is hidden rather than rendered as a dead option.
 */
export function resolveFeaturedNotes<T extends { slug: string }>(
  notes: readonly T[]
): ResolvedFeaturedNote<T>[] {
  const bySlug = new Map(notes.map((note) => [note.slug, note]));

  return FEATURED_NOTES.flatMap((definition) => {
    const members = definition.noteSlugs.flatMap((slug) => {
      const note = bySlug.get(slug);
      return note ? [note] : [];
    });

    if (members.length === 0) return [];

    return [
      {
        key: definition.key,
        label: definition.label,
        description: definition.description,
        notes: members,
        memberSlugs: members.map((note) => note.slug),
      },
    ];
  });
}

export type FeaturedSelectionState = "none" | "partial" | "complete";

export function featuredSelectionState(
  card: FeaturedGroup,
  selected: readonly string[]
): {
  state: FeaturedSelectionState;
  selectedCount: number;
  totalCount: number;
} {
  const chosen = new Set(selected);
  const selectedCount = card.memberSlugs.filter((slug) =>
    chosen.has(slug)
  ).length;
  const totalCount = card.memberSlugs.length;

  return {
    state:
      selectedCount === 0
        ? "none"
        : selectedCount === totalCount
          ? "complete"
          : "partial",
    selectedCount,
    totalCount,
  };
}

function missingMembers(
  card: FeaturedGroup,
  selected: readonly string[]
): string[] {
  const chosen = new Set(selected);
  return card.memberSlugs.filter((slug) => !chosen.has(slug));
}

/** True when every missing member can be added without crossing the limit. */
export function canAddFeaturedSelection(
  card: FeaturedGroup,
  selected: readonly string[],
  maxSelected: number
): boolean {
  return selected.length + missingMembers(card, selected).length <= maxSelected;
}

/** Add every missing member. Unknown or already-selected slugs are ignored. */
export function addFeaturedSelection(
  card: FeaturedGroup,
  selected: readonly string[]
): string[] {
  return [...selected, ...missingMembers(card, selected)];
}

/** Remove every member of the card from the selection. */
export function removeFeaturedSelection(
  card: FeaturedGroup,
  selected: readonly string[]
): string[] {
  const members = new Set(card.memberSlugs);
  return selected.filter((slug) => !members.has(slug));
}

/** True when any selected note is outside the five featured cards. */
export function hasNonFeaturedSelection(
  cards: readonly FeaturedGroup[],
  selected: readonly string[]
): boolean {
  const featured = new Set(cards.flatMap((card) => card.memberSlugs));
  return selected.some((slug) => !featured.has(slug));
}

export interface CollapsedNoteLabel {
  key: string;
  label: string;
}

/**
 * Collapse a list of selected/resolved notes into display labels: one label per
 * featured card plus every note that is not part of a featured card.
 */
export function collapseFeaturedNoteLabels<
  T extends { slug: string; name: string },
>(notes: readonly T[]): CollapsedNoteLabel[] {
  const labels: CollapsedNoteLabel[] = [];
  const consumed = new Set<string>();

  for (const definition of FEATURED_NOTES) {
    const members = notes.filter((note) =>
      definition.noteSlugs.includes(note.slug)
    );
    if (members.length === 0) continue;

    labels.push({ key: `featured:${definition.key}`, label: definition.label });
    for (const member of members) consumed.add(member.slug);
  }

  for (const note of notes) {
    if (consumed.has(note.slug)) continue;
    labels.push({ key: `note:${note.slug}`, label: note.name });
  }

  return labels;
}
