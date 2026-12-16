import { describe, expect, it } from "vitest";
import { preferencesEqual } from "./compare";
import { recommendationPreferencesSchema } from "./input";

const base = recommendationPreferencesSchema.parse({
  loveNotes: ["vanilla", "rose"],
  likeNotes: ["bergamot"],
  avoidNotes: ["oud"],
  requiredNotes: ["amber"],
  families: ["Floral", "Warm/Sweet"],
  avoidFamilies: ["Oud"],
  requiredFamilies: ["Woody/Musky"],
  occasions: ["Office", "Night Out"],
  season: "warm",
  budgetPhp: 15000,
  audience: "unisex",
  strictAudience: true,
  longevity: "long",
  sillage: "moderate",
});

describe("preferencesEqual", () => {
  it("treats identical briefs as equal", () => {
    expect(preferencesEqual(base, { ...base })).toBe(true);
  });

  it("ignores the order of every selection list", () => {
    const reordered = recommendationPreferencesSchema.parse({
      ...base,
      loveNotes: [...base.loveNotes].reverse(),
      families: [...base.families].reverse(),
      occasions: [...base.occasions].reverse(),
    });
    expect(preferencesEqual(base, reordered)).toBe(true);
  });

  it("treats an omitted budget and no budget limit as the same", () => {
    const withoutBudget = recommendationPreferencesSchema.parse({
      ...base,
      budgetPhp: undefined,
    });
    expect(withoutBudget.budgetPhp).toBeUndefined();
    expect(
      preferencesEqual(withoutBudget, {
        ...withoutBudget,
        budgetPhp: undefined,
      })
    ).toBe(true);
  });

  it("detects a different selection, scalar, or budget", () => {
    expect(
      preferencesEqual(base, { ...base, loveNotes: ["vanilla"] })
    ).toBe(false);
    expect(
      preferencesEqual(base, { ...base, avoidNotes: ["oud", "musk"] })
    ).toBe(false);
    expect(preferencesEqual(base, { ...base, season: "cool" })).toBe(false);
    expect(preferencesEqual(base, { ...base, strictAudience: false })).toBe(
      false
    );
    expect(preferencesEqual(base, { ...base, budgetPhp: 16000 })).toBe(false);
    expect(
      preferencesEqual(base, { ...base, budgetPhp: undefined })
    ).toBe(false);
  });

  it("detects duplicates that change the meaning of a list", () => {
    // The schema rejects duplicates, but the comparison must not pretend two
    // different lists are the same just because they hold the same members.
    expect(
      preferencesEqual(base, { ...base, loveNotes: ["vanilla", "vanilla"] })
    ).toBe(false);
  });
});
