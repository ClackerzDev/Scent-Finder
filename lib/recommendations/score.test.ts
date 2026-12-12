import { describe, expect, it } from "vitest";
import type {
  RecommendationCandidate,
  RecommendationPreferences,
} from "./types";
import { MAX_MATCH_PERCENT, recommend } from "./score";

const notes = {
  vanilla: {
    slug: "vanilla",
    name: "Vanilla",
    layer: "base" as const,
    strength: 5,
    isDominant: true,
  },
  amber: {
    slug: "amber",
    name: "Amber",
    layer: "base" as const,
    strength: 4,
    isDominant: false,
  },
  musk: {
    slug: "musk",
    name: "Musk",
    layer: "base" as const,
    strength: 3,
    isDominant: false,
  },
  bergamot: {
    slug: "bergamot",
    name: "Bergamot",
    layer: "top" as const,
    strength: 5,
    isDominant: true,
  },
};

function preferences(
  overrides: Partial<RecommendationPreferences> = {}
): RecommendationPreferences {
  return {
    loveNotes: [],
    likeNotes: [],
    avoidNotes: [],
    allergyNotes: [],
    requiredNotes: [],
    families: [],
    occasions: [],
    season: "any",
    audience: "any",
    strictAudience: false,
    longevity: "any",
    sillage: "any",
    ...overrides,
  };
}

function candidate(
  overrides: Partial<RecommendationCandidate> & { id: number; name: string }
): RecommendationCandidate {
  return {
    slug: `scent-${overrides.id}`,
    brand: "Test House",
    concentration: "Eau de Parfum",
    audience: "unisex",
    pricePhp: 5000,
    priceUpdatedAt: "2026-12-12",
    description: "Synthetic fixture used only by the scorer tests.",
    season: "All season",
    seasonCode: "all",
    longevity: "Long-lasting (8–10 h)",
    longevityLevel: 3,
    sillage: "Moderate",
    sillageLevel: 3,
    occasions: ["Daily"],
    families: [{ name: "Warm/Sweet", weight: 5 }],
    notes: [notes.vanilla],
    ...overrides,
  };
}

const warmVanilla = candidate({
  id: 1,
  name: "Vanilla Nights",
  pricePhp: 9000,
  season: "Cool weather",
  seasonCode: "cool",
  longevityLevel: 4,
  sillageLevel: 4,
  occasions: ["Night Out", "Daily"],
  families: [
    { name: "Warm/Sweet", weight: 5 },
    { name: "Woody/Musky", weight: 2 },
  ],
  notes: [notes.vanilla, notes.amber, notes.musk],
});

const freshDay = candidate({
  id: 2,
  name: "Fresh Day",
  pricePhp: 3000,
  audience: "masculine",
  season: "Warm weather",
  seasonCode: "warm",
  longevityLevel: 2,
  sillageLevel: 2,
  occasions: ["Office", "Daily"],
  families: [{ name: "Fresh", weight: 5 }],
  notes: [notes.bergamot, notes.musk],
});

const softVanilla = candidate({
  id: 3,
  name: "Vanilla Light",
  pricePhp: 8000,
  audience: "feminine",
  occasions: ["Daily"],
  families: [
    { name: "Warm/Sweet", weight: 3 },
    { name: "Fresh", weight: 2 },
  ],
  notes: [
    { ...notes.vanilla, strength: 3, isDominant: false },
    { ...notes.bergamot, strength: 2, isDominant: false },
  ],
});

describe("recommend", () => {
  it("ranks a stronger loved note above a weaker one", () => {
    const response = recommend([softVanilla, warmVanilla], {
      ...preferences({ loveNotes: ["vanilla"] }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Vanilla Nights",
      "Vanilla Light",
    ]);
    expect(response.results[0].matchPercent).toBeGreaterThan(
      response.results[1].matchPercent
    );
  });

  it("hard-excludes any fragrance containing an allergy note", () => {
    const response = recommend([warmVanilla, freshDay, softVanilla], {
      ...preferences({
        loveNotes: ["vanilla"],
        allergyNotes: ["bergamot"],
      }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Vanilla Nights",
    ]);
    expect(response.excluded).toMatchObject({
      allergy: 2,
      total: 2,
    });
  });

  it("hard-excludes fragrances missing a required note", () => {
    const response = recommend([warmVanilla, freshDay, softVanilla], {
      ...preferences({ requiredNotes: ["vanilla"] }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Vanilla Nights",
      "Vanilla Light",
    ]);
    expect(response.excluded.required).toBe(1);
  });

  it("hard-excludes fragrances over budget", () => {
    const response = recommend([warmVanilla, freshDay, softVanilla], {
      ...preferences({ loveNotes: ["bergamot"], budgetPhp: 4000 }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Fresh Day",
    ]);
    expect(response.excluded).toMatchObject({ budget: 2, total: 2 });
  });

  it("strict audience keeps unisex but removes the opposite audience", () => {
    const response = recommend([warmVanilla, freshDay, softVanilla], {
      ...preferences({
        loveNotes: ["vanilla", "bergamot"],
        audience: "masculine",
        strictAudience: true,
      }),
    });

    expect(
      response.results.map((result) => result.fragrance.name).sort()
    ).toEqual(["Fresh Day", "Vanilla Nights"]);
    expect(response.excluded.audience).toBe(1);
  });

  it("does not treat avoided notes as hard exclusions, only as a penalty", () => {
    const heavy = candidate({
      id: 4,
      name: "Vanilla + Musk",
      notes: [{ ...notes.vanilla, strength: 3, isDominant: false }, notes.musk],
      families: [{ name: "Warm/Sweet", weight: 5 }],
    });
    const clean = candidate({
      id: 5,
      name: "Clean Vanilla",
      notes: [{ ...notes.vanilla, strength: 3, isDominant: false }],
      families: [{ name: "Warm/Sweet", weight: 5 }],
    });

    const response = recommend([heavy, clean], {
      ...preferences({ loveNotes: ["vanilla"], avoidNotes: ["musk"] }),
    });

    expect(response.results[0].fragrance.name).toBe("Clean Vanilla");
    expect(response.results[1].avoidedNotes.map((note) => note.name)).toEqual([
      "Musk",
    ]);
    expect(response.excluded.total).toBe(0);
  });

  it("gives all-season scents partial season credit", () => {
    const response = recommend([softVanilla], {
      ...preferences({ season: "warm" }),
    });

    expect(response.results[0].matchPercent).toBe(65);
  });

  it("explains the match and lists matched notes", () => {
    const response = recommend([warmVanilla], {
      ...preferences({
        loveNotes: ["vanilla"],
        requiredNotes: ["amber"],
        families: ["Warm/Sweet"],
        occasions: ["Night Out"],
        season: "cool",
        budgetPhp: 10000,
      }),
    });

    const [match] = response.results;
    expect(match.matchPercent).toBeLessThanOrEqual(MAX_MATCH_PERCENT);
    expect(match.reasons.join(" ")).toContain("Vanilla");
    expect(match.reasons.join(" ")).toContain("required note: Amber");
    expect(match.reasons.join(" ")).toContain("Night Out");
    expect(match.reasons.join(" ")).toContain("₱9,000");
    expect(match.matchedNotes.map((note) => note.kind)).toEqual(
      expect.arrayContaining(["love", "required"])
    );
  });

  it("never reports a perfect 100%", () => {
    const perfect = candidate({
      id: 6,
      name: "Perfect Fit",
      season: "Cool weather",
      seasonCode: "cool",
      longevityLevel: 4,
      sillageLevel: 4,
      occasions: ["Night Out", "Daily"],
      families: [{ name: "Warm/Sweet", weight: 5 }],
      notes: [notes.vanilla],
    });

    const response = recommend([perfect], {
      ...preferences({
        loveNotes: ["vanilla"],
        families: ["Warm/Sweet"],
        occasions: ["Night Out"],
        season: "cool",
        longevity: "very-long",
        sillage: "strong",
      }),
    });

    expect(response.results[0].matchPercent).toBe(MAX_MATCH_PERCENT);
  });

  it("counts every exclusion reason without double-counting totals", () => {
    const excludedTwice = candidate({
      id: 7,
      name: "Too Much",
      pricePhp: 20000,
      notes: [{ ...notes.bergamot }, { ...notes.vanilla }],
    });

    const response = recommend([excludedTwice], {
      ...preferences({
        allergyNotes: ["bergamot"],
        budgetPhp: 5000,
      }),
    });

    expect(response.excluded).toEqual({
      allergy: 1,
      required: 0,
      budget: 1,
      audience: 0,
      total: 1,
    });
  });

  it("hides results that do not clear the relevance floor", () => {
    const response = recommend([warmVanilla, freshDay], {
      ...preferences({ loveNotes: ["vanilla"] }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Vanilla Nights",
    ]);
  });

  it("returns an empty result set for an empty catalog", () => {
    const response = recommend([], preferences({ loveNotes: ["vanilla"] }));

    expect(response.results).toEqual([]);
    expect(response.totalCandidates).toBe(0);
  });
});
