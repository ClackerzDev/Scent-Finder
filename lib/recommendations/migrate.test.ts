import { describe, expect, it } from "vitest";
import {
  mapLegacyMatchPreferences,
  mapLegacyQuizPreferences,
  mapStoredMatchPreferences,
} from "./migrate";

const slugs = (prefix: string, count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => `${prefix}-${String(index + 1).padStart(2, "0")}`
  );

describe("mapLegacyQuizPreferences", () => {
  const legacy = {
    version: 1,
    lovedFamilies: ["Floral", "Warm/Sweet"],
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

  it("maps every old quiz bucket onto canonical preferences", () => {
    const result = mapLegacyQuizPreferences(legacy);

    expect(result).toMatchObject({
      loveNotes: ["rose"],
      likeNotes: [],
      avoidNotes: ["oud"],
      requiredNotes: ["vanilla"],
      families: ["Warm/Sweet"],
      avoidFamilies: ["Oud"],
      requiredFamilies: ["Floral"],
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
      mustHaveFamilies: [],
      mustHaveNotes: ["vanilla"],
    });

    expect(result?.loveNotes).toEqual([]);
    expect(result?.requiredNotes).toEqual(["vanilla"]);
  });

  it("drops must-haves that were not loved in the old UI", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      mustHaveNotes: ["oud"],
      mustHaveFamilies: ["Fresh"],
    });

    expect(result?.requiredNotes).toEqual([]);
    expect(result?.requiredFamilies).toEqual([]);
  });

  it("lets a hard avoid win over a contradictory loved family", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      lovedFamilies: ["Floral"],
      mustHaveFamilies: ["Floral"],
      avoidedFamilies: ["Floral"],
    });

    expect(result?.families).toEqual([]);
    expect(result?.requiredFamilies).toEqual([]);
    expect(result?.avoidFamilies).toEqual(["Floral"]);
  });

  it("lets a hard avoid win over a contradictory loved note", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      lovedNotes: ["vanilla"],
      mustHaveNotes: ["vanilla"],
      avoidedNotes: ["vanilla"],
    });

    expect(result?.loveNotes).toEqual([]);
    expect(result?.requiredNotes).toEqual([]);
    expect(result?.avoidNotes).toEqual(["vanilla"]);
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

  it("keeps a maximum-size valid quiz save", () => {
    const result = mapLegacyQuizPreferences({
      ...legacy,
      lovedFamilies: ["Fresh", "Warm/Sweet", "Floral", "Woody/Musky", "Oud"],
      mustHaveFamilies: ["Fresh"],
      avoidedFamilies: [],
      lovedNotes: slugs("love", 10),
      mustHaveNotes: ["love-01", "love-02"],
      avoidedNotes: slugs("avoid", 15),
    });

    expect(result?.loveNotes).toHaveLength(8);
    expect(result?.requiredNotes).toHaveLength(2);
    expect(result?.avoidNotes).toHaveLength(15);
    expect(result?.families).toHaveLength(4);
    expect(result?.requiredFamilies).toEqual(["Fresh"]);
  });

  it("rejects malformed values and another storage version", () => {
    expect(mapLegacyQuizPreferences(null)).toBeNull();
    expect(
      mapLegacyQuizPreferences({ ...legacy, version: 2 })
    ).toBeNull();
    expect(
      mapLegacyQuizPreferences({
        ...legacy,
        lovedNotes: ["Not A Slug"],
      })
    ).toBeNull();
  });
});

describe("mapLegacyMatchPreferences", () => {
  it("folds the old allergy bucket into ordinary avoid notes", () => {
    const result = mapLegacyMatchPreferences({
      version: 1,
      preferences: {
        loveNotes: ["vanilla"],
        avoidNotes: ["oud"],
        allergyNotes: ["rose"],
        budgetPhp: 5000,
      },
    });

    expect(result?.preferences).toMatchObject({
      loveNotes: ["vanilla"],
      avoidNotes: ["oud", "rose"],
      budgetPhp: 5000,
      season: "any",
    });
    expect(result?.preferences).not.toHaveProperty("allergyNotes");
    expect(result?.movedAllergyNotes).toBe(true);
    expect(result?.converted).toBe(true);
  });

  it("silently strips an empty allergy bucket", () => {
    const result = mapLegacyMatchPreferences({
      version: 1,
      preferences: { loveNotes: ["vanilla"], allergyNotes: [] },
    });

    expect(result?.preferences.loveNotes).toEqual(["vanilla"]);
    expect(result?.movedAllergyNotes).toBe(false);
    expect(result?.converted).toBe(true);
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

describe("mapStoredMatchPreferences", () => {
  const current = {
    loveNotes: ["vanilla"],
    avoidNotes: ["oud"],
    requiredNotes: ["rose"],
    families: ["Floral"],
    avoidFamilies: ["Oud"],
    requiredFamilies: [],
    occasions: ["Office"],
    season: "cool",
    audience: "any",
    strictAudience: false,
    longevity: "any",
    sillage: "any",
  };

  it("passes a current v2 save through unchanged", () => {
    const result = mapStoredMatchPreferences({
      version: 2,
      preferences: current,
    });

    expect(result?.preferences).toMatchObject(current);
    expect(result?.converted).toBe(false);
    expect(result?.movedAllergyNotes).toBe(false);
  });

  it("upgrades the previous v2 shape with an empty allergy bucket", () => {
    const result = mapStoredMatchPreferences({
      version: 2,
      preferences: { ...current, allergyNotes: [] },
    });

    expect(result?.preferences).toMatchObject(current);
    expect(result?.converted).toBe(true);
    expect(result?.movedAllergyNotes).toBe(false);
  });

  it("upgrades the previous v2 shape and keeps every allergy note", () => {
    const result = mapStoredMatchPreferences({
      version: 2,
      preferences: {
        ...current,
        avoidNotes: slugs("avoid", 8),
        allergyNotes: slugs("allergy", 8),
      },
    });

    expect(result?.preferences.avoidNotes).toHaveLength(16);
    expect(result?.preferences.avoidNotes).toEqual([
      ...slugs("avoid", 8),
      ...slugs("allergy", 8),
    ]);
    expect(result?.preferences).not.toHaveProperty("allergyNotes");
    expect(result?.movedAllergyNotes).toBe(true);
    expect(result?.converted).toBe(true);
  });

  it("rejects a wrong version or unusable preferences", () => {
    expect(
      mapStoredMatchPreferences({ version: 1, preferences: current })
    ).toBeNull();
    expect(mapStoredMatchPreferences({ preferences: current })).toBeNull();
    expect(
      mapStoredMatchPreferences({
        version: 2,
        preferences: { ...current, allergyNotes: [], loveNotes: ["Not A Slug"] },
      })
    ).toBeNull();
  });
});
