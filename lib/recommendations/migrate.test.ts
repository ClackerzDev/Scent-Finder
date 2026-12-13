import { describe, expect, it } from "vitest";
import {
  mapLegacyMatchPreferences,
  mapLegacyQuizPreferences,
} from "./migrate";

describe("mapLegacyQuizPreferences", () => {
  const legacy = {
    version: 1,
    lovedFamilies: ["Floral"],
    lovedNotes: ["vanilla", "rose"],
    mustHaveFamilies: ["Floral"],
    mustHaveNotes: ["vanilla", "not-loved"],
    avoidedFamilies: ["Oud"],
    avoidedNotes: ["oud"],
    occasion: "Office",
    season: "Warm weather",
    maxPricePhp: 15000,
    audience: "unisex",
  };

  it("maps the old quiz object onto canonical preferences", () => {
    const result = mapLegacyQuizPreferences(legacy);

    expect(result).toMatchObject({
      loveNotes: ["rose"],
      likeNotes: [],
      avoidNotes: ["oud"],
      allergyNotes: [],
      requiredNotes: ["vanilla"],
      families: ["Floral"],
      occasions: ["Office"],
      season: "warm",
      budgetPhp: 15000,
      audience: "unisex",
      strictAudience: false,
      longevity: "any",
      sillage: "any",
    });
  });

  it("keeps a sole must-have as a hard requirement", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      lovedFamilies: [],
      lovedNotes: ["vanilla"],
      mustHaveNotes: ["vanilla"],
    });

    expect(result?.loveNotes).toEqual([]);
    expect(result?.requiredNotes).toEqual(["vanilla"]);
  });

  it("drops must-haves that are not loved", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      mustHaveNotes: ["oud"],
    });

    expect(result?.requiredNotes).toEqual([]);
  });

  it("treats an unset season and budget as unconstrained", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      season: null,
      maxPricePhp: null,
    });

    expect(result?.season).toBe("any");
    expect(result?.budgetPhp).toBeUndefined();
  });

  it("rejects a value the canonical schema would not accept", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      lovedNotes: ["vanilla"],
      avoidedNotes: ["vanilla"],
    });

    expect(result).toBeNull();
  });

  it("ignores objects from another storage version", () => {
    expect(
      mapLegacyQuizPreferences({ ...legacy, version: 2 })
    ).toBeNull();
    expect(mapLegacyQuizPreferences(null)).toBeNull();
  });
});

describe("mapLegacyMatchPreferences", () => {
  it("reads the old canonical envelope", () => {
    const result = mapLegacyMatchPreferences({
      version: 1,
      preferences: {
        loveNotes: ["vanilla"],
        avoidNotes: ["oud"],
        allergyNotes: ["rose"],
        budgetPhp: 5000,
      },
    });

    expect(result).toMatchObject({
      loveNotes: ["vanilla"],
      avoidNotes: ["oud"],
      allergyNotes: ["rose"],
      budgetPhp: 5000,
      season: "any",
    });
  });

  it("rejects a malformed or unversioned envelope", () => {
    expect(
      mapLegacyMatchPreferences({ version: 2, preferences: {} })
    ).toBeNull();
    expect(mapLegacyMatchPreferences({ preferences: {} })).toBeNull();
    expect(
      mapLegacyMatchPreferences({
        version: 1,
        preferences: { loveNotes: ["Not A Slug"] },
      })
    ).toBeNull();
  });
});
