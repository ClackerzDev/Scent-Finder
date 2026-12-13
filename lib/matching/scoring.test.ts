import { describe, expect, it } from "vitest";
import type { NoteFamily, NoteLayer } from "../catalog/types";
import {
  createEmptyPreferences,
  type Preferences,
} from "./preferences";
import {
  passesHardFilters,
  recommend,
  scoreFragrance,
  UnknownPreferenceError,
} from "./scoring";
import type { MatchFragrance, MatchNote } from "./types";

function note(
  slug: string,
  name: string,
  families: NoteFamily[],
  {
    layer = "heart",
    strength = 3,
    isDominant = false,
    aliases = [],
  }: {
    layer?: NoteLayer;
    strength?: number;
    isDominant?: boolean;
    aliases?: string[];
  } = {}
): MatchNote {
  return { slug, name, layer, strength, isDominant, families, aliases };
}

function fragrance(
  overrides: Partial<MatchFragrance> = {}
): MatchFragrance {
  return {
    id: 1,
    slug: "test-scent",
    name: "Test Scent",
    brand: "Test House",
    concentration: "Eau de Parfum",
    audience: "unisex",
    pricePhp: 10_000,
    priceUpdatedAt: "2026-12-12",
    season: "All season",
    longevity: "Long-lasting (8–10 h)",
    sillage: "Moderate",
    occasions: ["Daily"],
    families: [{ name: "Fresh", weight: 5 }],
    notes: [
      note("bergamot", "Bergamot", ["Fresh"], { layer: "top", strength: 4 }),
      note("vanilla", "Vanilla", ["Warm/Sweet"], {
        layer: "base",
        strength: 5,
        isDominant: true,
      }),
    ],
    ...overrides,
  };
}

function preferences(overrides: Partial<Preferences> = {}): Preferences {
  return {
    ...createEmptyPreferences(),
    lovedFamilies: ["Fresh"],
    ...overrides,
  };
}

describe("passesHardFilters", () => {
  it("excludes a fragrance with an avoided family", () => {
    expect(
      passesHardFilters(
        fragrance(),
        preferences({ avoidedFamilies: ["Fresh"] })
      )
    ).toBe(false);
  });

  it("excludes a fragrance with an avoided note", () => {
    expect(
      passesHardFilters(
        fragrance(),
        preferences({ avoidedNotes: ["vanilla"] })
      )
    ).toBe(false);
  });

  it("requires every must-have family and note", () => {
    expect(
      passesHardFilters(
        fragrance(),
        preferences({ mustHaveFamilies: ["Fresh"], mustHaveNotes: ["vanilla"] })
      )
    ).toBe(true);

    expect(
      passesHardFilters(
        fragrance(),
        preferences({ mustHaveFamilies: ["Oud"] })
      )
    ).toBe(false);

    expect(
      passesHardFilters(
        fragrance(),
        preferences({ mustHaveNotes: ["oud"] })
      )
    ).toBe(false);
  });

  it("uses an inclusive budget ceiling", () => {
    expect(
      passesHardFilters(
        fragrance({ pricePhp: 10_000 }),
        preferences({ maxPricePhp: 10_000 })
      )
    ).toBe(true);

    expect(
      passesHardFilters(
        fragrance({ pricePhp: 10_001 }),
        preferences({ maxPricePhp: 10_000 })
      )
    ).toBe(false);
  });
});

describe("scoreFragrance", () => {
  it("gives full family credit when one loved family has weight 5", () => {
    const result = scoreFragrance(fragrance(), preferences());
    expect(result.total).toBe(40);
    expect(result.activeMax).toBe(40);
    expect(result.matchPercent).toBe(100);
  });

  it("gives partial family credit for coverage", () => {
    const result = scoreFragrance(
      fragrance(),
      preferences({ lovedFamilies: ["Fresh", "Oud"] })
    );
    expect(result.total).toBe(20);
    expect(result.activeMax).toBe(40);
    expect(result.matchPercent).toBe(50);
  });

  it("weights loved notes by strength and dominant flag", () => {
    const dominant = scoreFragrance(
      fragrance(),
      preferences({ lovedFamilies: [], lovedNotes: ["vanilla"] })
    );
    expect(dominant.total).toBe(30);
    expect(dominant.matchPercent).toBe(100);

    const supporting = scoreFragrance(
      fragrance(),
      preferences({ lovedFamilies: [], lovedNotes: ["bergamot"] })
    );
    expect(supporting.total).toBe(14);
    expect(supporting.matchPercent).toBe(47);
  });

  it("adds occasion, season, and audience points", () => {
    const result = scoreFragrance(
      fragrance({
        audience: "masculine",
        season: "Cool weather",
        occasions: ["Night Out", "Formal"],
      }),
      preferences({
        occasion: "Night Out",
        season: "Cool weather",
        audience: "masculine",
      })
    );

    expect(result.total).toBe(40 + 15 + 10 + 5);
    expect(result.activeMax).toBe(70);
    expect(result.matchPercent).toBe(100);
  });

  it("gives partial credit to all-season and unisex profiles", () => {
    const result = scoreFragrance(
      fragrance({ audience: "unisex", season: "All season" }),
      preferences({
        occasion: "Night Out",
        season: "Cool weather",
        audience: "feminine",
      })
    );

    expect(result.total).toBe(40 + 8 + 3);
    expect(result.matchPercent).toBe(73);
  });

  it("explains a match without making safety claims", () => {
    const result = scoreFragrance(
      fragrance({
        pricePhp: 10_000,
        occasions: ["Night Out"],
        season: "Cool weather",
        audience: "masculine",
      }),
      preferences({
        lovedFamilies: ["Fresh", "Warm/Sweet"],
        lovedNotes: ["vanilla"],
        mustHaveFamilies: ["Fresh"],
        occasion: "Night Out",
        season: "Cool weather",
        audience: "masculine",
        maxPricePhp: 15_000,
      })
    );

    expect(result.reasons).toContain("Loved family present: Fresh.");
    expect(result.reasons).toContain("Loved note present: Vanilla.");
    expect(result.reasons).toContain("Includes your must-have Fresh.");
    expect(result.reasons).toContain("Tagged for Night Out.");
    expect(result.reasons).toContain("Season fit: Cool weather.");
    expect(result.reasons).toContain(
      "Masculine profile matches your preference."
    );
    expect(result.reasons).toContain("Within your ₱15,000 budget.");
    expect(result.reasons.join(" ").toLowerCase()).not.toMatch(
      /safe|allerg/
    );
  });

  it("returns a clear explanation when nothing soft matched", () => {
    const result = scoreFragrance(
      fragrance({
        families: [{ name: "Oud", weight: 5 }],
        notes: [note("oud", "Oud", ["Oud"])],
      }),
      preferences()
    );

    expect(result.total).toBe(0);
    expect(result.reasons).toEqual([
      "Cleared your hard filters; no loved notes or families matched.",
    ]);
  });
});

describe("recommend", () => {
  it("ranks by score, counts exclusions, and resolves note labels", () => {
    const catalog = [
      fragrance({
        id: 1,
        slug: "fresh-match",
        name: "Fresh Match",
        families: [{ name: "Fresh", weight: 5 }],
        notes: [note("bergamot", "Bergamot", ["Fresh"], { strength: 4 })],
      }),
      fragrance({
        id: 2,
        slug: "warm-match",
        name: "Warm Match",
        families: [{ name: "Warm/Sweet", weight: 5 }],
        notes: [
          note("vanilla", "Vanilla", ["Warm/Sweet"], {
            strength: 5,
            isDominant: true,
          }),
        ],
      }),
      fragrance({
        id: 3,
        slug: "over-budget",
        name: "Over Budget",
        families: [{ name: "Fresh", weight: 5 }],
        pricePhp: 50_000,
      }),
      fragrance({
        id: 4,
        slug: "avoided",
        name: "Avoided",
        families: [{ name: "Fresh", weight: 5 }],
        notes: [note("oud", "Oud", ["Oud"])],
      }),
    ];

    const result = recommend(
      catalog,
      preferences({
        lovedFamilies: ["Fresh", "Warm/Sweet"],
        lovedNotes: ["vanilla"],
        avoidedNotes: ["oud"],
        maxPricePhp: 20_000,
      })
    );

    expect(result.catalogCount).toBe(4);
    expect(result.matchCount).toBe(2);
    expect(result.excludedCount).toBe(2);
    expect(result.results.map((item) => item.slug)).toEqual([
      "warm-match",
      "fresh-match",
    ]);
    expect(result.results[0].matchPercent).toBe(71);
    expect(result.results[1].matchPercent).toBe(29);
    expect(result.summary.lovedNotes).toEqual([
      { slug: "vanilla", name: "Vanilla" },
    ]);
    expect(result.summary.avoidedNoteCount).toBe(1);
    expect(result.summary.maxPricePhp).toBe(20_000);
  });

  it("returns at most ten results", () => {
    const catalog = Array.from({ length: 12 }, (_, index) =>
      fragrance({
        id: index + 1,
        slug: `scent-${String(index + 1).padStart(2, "0")}`,
        name: `Scent ${String(index + 1).padStart(2, "0")}`,
      })
    );

    const result = recommend(catalog, preferences());
    expect(result.results).toHaveLength(10);
    expect(result.matchCount).toBe(12);
    expect(result.limit).toBe(10);
  });

  it("breaks ties deterministically by name", () => {
    const catalog = [
      fragrance({ id: 1, slug: "b", name: "Beta" }),
      fragrance({ id: 2, slug: "a", name: "Alpha" }),
    ];

    const result = recommend(catalog, preferences());
    expect(result.results.map((item) => item.name)).toEqual(["Alpha", "Beta"]);
  });

  it("rejects preferences that reference a note outside the catalog", () => {
    expect(() =>
      recommend(
        [fragrance()],
        preferences({ lovedNotes: ["discontinued-note"] })
      )
    ).toThrow(UnknownPreferenceError);
  });

  it("keeps hard filters hard even when a scent is a strong taste match", () => {
    const result = recommend(
      [fragrance({ families: [{ name: "Fresh", weight: 5 }] })],
      preferences({
        lovedFamilies: ["Fresh"],
        avoidedFamilies: ["Fresh"],
      })
    );

    // Direct scoring calls bypass the schema; the hard filter still wins.
    expect(result.matchCount).toBe(0);
    expect(result.results).toEqual([]);
  });
});
