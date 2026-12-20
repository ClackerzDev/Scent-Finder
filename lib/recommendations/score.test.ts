import { describe, expect, it } from "vitest";
import type {
  RecommendationCandidate,
  RecommendationPreferences,
} from "./types";
import {
  ALGORITHM_VERSION,
  MAX_MATCHES,
  MAX_MATCH_PERCENT,
  recommend,
} from "./score";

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
    requiredNotes: [],
    families: [],
    avoidFamilies: [],
    requiredFamilies: [],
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

  it("hard-excludes any fragrance containing an avoided note", () => {
    const response = recommend([warmVanilla, freshDay, softVanilla], {
      ...preferences({
        loveNotes: ["vanilla"],
        avoidNotes: ["bergamot"],
      }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Vanilla Nights",
    ]);
    expect(response.excluded).toMatchObject({
      avoid: 2,
      total: 2,
    });
  });

  it("hard-excludes any fragrance whose curated profile has an avoided family", () => {
    const oud = candidate({
      id: 8,
      name: "Oud Vanilla",
      families: [
        { name: "Oud", weight: 5 },
        { name: "Warm/Sweet", weight: 2 },
      ],
      notes: [notes.vanilla],
    });
    const clean = candidate({
      id: 9,
      name: "Clean Vanilla",
      families: [{ name: "Warm/Sweet", weight: 5 }],
      notes: [notes.vanilla],
    });

    const response = recommend([oud, clean], {
      ...preferences({
        loveNotes: ["vanilla"],
        avoidFamilies: ["Oud"],
      }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Clean Vanilla",
    ]);
    expect(response.excluded).toMatchObject({ avoid: 1, total: 1 });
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

  it("hard-excludes fragrances missing a required family", () => {
    const oud = candidate({
      id: 10,
      name: "Oud Vanilla",
      families: [
        { name: "Oud", weight: 5 },
        { name: "Warm/Sweet", weight: 2 },
      ],
      notes: [notes.vanilla],
    });
    const clean = candidate({
      id: 11,
      name: "Clean Vanilla",
      families: [{ name: "Warm/Sweet", weight: 5 }],
      notes: [notes.vanilla],
    });

    const response = recommend([oud, clean], {
      ...preferences({
        loveNotes: ["vanilla"],
        requiredFamilies: ["Oud"],
      }),
    });

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Oud Vanilla",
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

  it("does not score avoided notes; they are removed before ranking", () => {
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

    expect(response.results.map((result) => result.fragrance.name)).toEqual([
      "Clean Vanilla",
    ]);
    expect(response.excluded).toEqual({
      avoid: 1,
      required: 0,
      budget: 0,
      audience: 0,
      total: 1,
    });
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
        requiredFamilies: ["Warm/Sweet"],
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
    expect(match.reasons.join(" ")).toContain("required family: Warm/Sweet");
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
        avoidNotes: ["bergamot"],
        budgetPhp: 5000,
      }),
    });

    expect(response.excluded).toEqual({
      avoid: 1,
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

  it("returns at most ten ranked results", () => {
    const many = Array.from({ length: 12 }, (_, index) =>
      candidate({
        id: 20 + index,
        name: `Vanilla Clone ${String(index + 1).padStart(2, "0")}`,
        pricePhp: 5000 + index,
        notes: [notes.vanilla],
      })
    );

    const response = recommend(many, {
      ...preferences({ loveNotes: ["vanilla"] }),
    });

    expect(response.results).toHaveLength(MAX_MATCHES);
    expect(MAX_MATCHES).toBe(10);
  });

  it("reports the rules-v2 algorithm version", () => {
    expect(recommend([], preferences()).algorithmVersion).toBe(
      ALGORITHM_VERSION
    );
    expect(ALGORITHM_VERSION).toBe("rules-v2");
  });

  it("returns an empty result set for an empty catalog", () => {
    const response = recommend([], preferences({ loveNotes: ["vanilla"] }));

    expect(response.results).toEqual([]);
    expect(response.totalCandidates).toBe(0);
  });
});

describe("feedback ranking layer", () => {
  const basePreferences = preferences({ loveNotes: ["vanilla"] });
  const midVanilla = candidate({
    id: 39,
    name: "Mid Vanilla",
    notes: [{ ...notes.vanilla, strength: 4, isDominant: false }],
  });

  function basePercent(target: RecommendationCandidate): number {
    const response = recommend([target], basePreferences);
    return response.results[0]?.matchPercent ?? 0;
  }

  it("leaves anonymous responses unchanged with no feedback metadata", () => {
    const anonymous = recommend([warmVanilla, softVanilla], basePreferences);
    expect(anonymous.feedbackApplied).toBeUndefined();
    expect(anonymous.feedbackAdjustmentVersion).toBeUndefined();
    expect("feedbackApplied" in anonymous).toBe(false);

    const emptyMap = recommend(
      [warmVanilla, softVanilla],
      basePreferences,
      new Map()
    );
    expect(emptyMap.feedbackApplied).toBeUndefined();
    expect(emptyMap).toEqual(anonymous);
  });

  it("adds +4 for wishlist, exempting it from the tried/owned penalty", () => {
    const base = basePercent(midVanilla);
    expect(base).toBe(80);
    const response = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: true, tried: true, owned: true, sentiment: null }],
    ]));
    expect(response.results[0].matchPercent).toBe(base + 4);
    expect(response.feedbackApplied).toBe(true);
    expect(response.feedbackAdjustmentVersion).toBe("feedback-v1");
  });

  it("applies -8 once for tried or owned when not wishlisted", () => {
    const base = basePercent(midVanilla);

    const tried = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: false, tried: true, owned: false, sentiment: null }],
    ]));
    expect(tried.results[0].matchPercent).toBe(base - 8);

    const both = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: false, tried: true, owned: true, sentiment: null }],
    ]));
    expect(both.results[0].matchPercent).toBe(base - 8);

    const owned = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: false, tried: false, owned: true, sentiment: null }],
    ]));
    expect(owned.results[0].matchPercent).toBe(base - 8);
  });

  it("applies -10 for dislike and stacks with wishlist or tried/owned", () => {
    const base = basePercent(midVanilla);

    const dislike = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: false, tried: false, owned: false, sentiment: "dislike" }],
    ]));
    expect(dislike.results[0].matchPercent).toBe(base - 10);

    const wishlistDislike = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: true, tried: false, owned: false, sentiment: "dislike" }],
    ]));
    expect(wishlistDislike.results[0].matchPercent).toBe(base - 6);

    const triedDislike = recommend([midVanilla], basePreferences, new Map([
      [midVanilla.id, { wishlist: false, tried: true, owned: false, sentiment: "dislike" }],
    ]));
    expect(triedDislike.results[0].matchPercent).toBe(base - 18);
  });

  it("records love and like without changing the score", () => {
    const base = basePercent(midVanilla);
    for (const sentiment of ["love", "like"] as const) {
      const response = recommend([midVanilla], basePreferences, new Map([
        [midVanilla.id, { wishlist: false, tried: false, owned: false, sentiment }],
      ]));
      expect(response.results[0].matchPercent).toBe(base);
      expect(response.feedbackApplied).toBe(true);
    }
  });

  it("re-ranks after adjustment and keeps rules-v2 as the base version", () => {
    const strong = candidate({
      id: 40,
      name: "Strong Vanilla",
      notes: [{ ...notes.vanilla, strength: 4, isDominant: false }],
    });
    const softer = candidate({
      id: 41,
      name: "Softer Vanilla",
      notes: [{ ...notes.vanilla, strength: 3, isDominant: true }],
    });

    const before = recommend([strong, softer], basePreferences);
    expect(before.results.map((r) => r.fragrance.name)).toEqual([
      "Strong Vanilla",
      "Softer Vanilla",
    ]);
    expect(before.results.map((r) => r.matchPercent)).toEqual([80, 75]);

    const after = recommend([strong, softer], basePreferences, new Map([
      [strong.id, { wishlist: false, tried: false, owned: false, sentiment: "dislike" }],
    ]));
    expect(after.algorithmVersion).toBe("rules-v2");
    expect(after.results.map((r) => r.fragrance.name)).toEqual([
      "Softer Vanilla",
      "Strong Vanilla",
    ]);
    expect(after.results.map((r) => r.matchPercent)).toEqual([75, 70]);
  });

  it("applies the floor after the adjustment hides low scorers and shows boosted ones", () => {
    const low = candidate({
      id: 42,
      name: "Low Vanilla",
      notes: [{ ...notes.vanilla, strength: 1, isDominant: false }],
    });
    expect(recommend([low], basePreferences).results[0].matchPercent).toBe(20);

    const hidden = recommend([low], basePreferences, new Map([
      [low.id, { wishlist: false, tried: true, owned: false, sentiment: null }],
    ]));
    expect(hidden.results).toEqual([]);

    const boosted = recommend([low], basePreferences, new Map([
      [low.id, { wishlist: true, tried: false, owned: false, sentiment: null }],
    ]));
    expect(boosted.results[0].matchPercent).toBe(24);
  });

  it("caps adjusted scores at 99 and never drops below zero", () => {
    const perfect = candidate({
      id: 43,
      name: "Perfect Vanilla",
      notes: [{ ...notes.vanilla, strength: 5, isDominant: true }],
    });
    expect(recommend([perfect], basePreferences).results[0].matchPercent).toBe(99);

    const wishlisted = recommend([perfect], basePreferences, new Map([
      [perfect.id, { wishlist: true, tried: false, owned: false, sentiment: null }],
    ]));
    expect(wishlisted.results[0].matchPercent).toBe(MAX_MATCH_PERCENT);

    const low = candidate({
      id: 44,
      name: "Very Low Vanilla",
      notes: [{ ...notes.vanilla, strength: 1, isDominant: false }],
    });
    const crushed = recommend([low], basePreferences, new Map([
      [low.id, { wishlist: false, tried: true, owned: true, sentiment: "dislike" }],
    ]));
    expect(crushed.results).toEqual([]);
  });
});
