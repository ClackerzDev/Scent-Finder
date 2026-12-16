import { describe, expect, it } from "vitest";
import { sanitizePreferences } from "./sanitize";
import type { RecommendationOptions } from "./types";

const options: RecommendationOptions = {
  notes: [
    { slug: "vanilla", name: "Vanilla", families: ["Warm/Sweet"], aliases: [] },
    { slug: "rose", name: "Rose", families: ["Floral"], aliases: [] },
    { slug: "oud", name: "Oud", families: ["Oud"], aliases: [] },
  ],
  families: ["Warm/Sweet", "Floral", "Oud"],
  occasions: ["Daily", "Office"],
  fragranceCount: 3,
  priceMin: 3000,
  priceMax: 20000,
};

describe("sanitizePreferences", () => {
  it("drops notes that are no longer in the catalog", () => {
    const result = sanitizePreferences(
      {
        loveNotes: ["vanilla", "discontinued-note"],
        likeNotes: ["gone"],
        avoidNotes: ["also-gone"],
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
      },
      options
    );

    expect(result?.loveNotes).toEqual(["vanilla"]);
    expect(result?.likeNotes).toEqual([]);
    expect(result?.avoidNotes).toEqual([]);
  });

  it("drops unknown families and occasions from every family bucket", () => {
    const result = sanitizePreferences(
      {
        loveNotes: ["vanilla"],
        families: ["Warm/Sweet", "NotAFamily"],
        avoidFamilies: ["Oud", "NotAFamily"],
        requiredFamilies: ["Floral", "NotAFamily"],
        occasions: ["Daily", "NotAnOccasion"],
      },
      options
    );

    expect(result?.families).toEqual(["Warm/Sweet"]);
    expect(result?.avoidFamilies).toEqual(["Oud"]);
    expect(result?.requiredFamilies).toEqual(["Floral"]);
    expect(result?.occasions).toEqual(["Daily"]);
  });

  it("keeps known must-have notes and drops the rest", () => {
    const result = sanitizePreferences(
      {
        loveNotes: ["vanilla"],
        requiredNotes: ["rose", "discontinued-note"],
      },
      options
    );

    expect(result?.requiredNotes).toEqual(["rose"]);
    expect(result?.loveNotes).toEqual(["vanilla"]);
  });

  it("rejects a save where one note sits in two buckets", () => {
    const result = sanitizePreferences(
      {
        loveNotes: ["vanilla"],
        requiredNotes: ["vanilla"],
      },
      options
    );

    expect(result).toBeNull();
  });

  it("rejects a save where one family sits in two buckets", () => {
    const result = sanitizePreferences(
      {
        families: ["Floral"],
        avoidFamilies: ["Floral"],
      },
      options
    );

    expect(result).toBeNull();
  });

  it("clamps a saved budget down to the catalog ceiling but never raises it", () => {
    expect(
      sanitizePreferences({ loveNotes: ["vanilla"], budgetPhp: 100 }, options)
        ?.budgetPhp
    ).toBe(100);
    expect(
      sanitizePreferences(
        { loveNotes: ["vanilla"], budgetPhp: 999_999 },
        options
      )?.budgetPhp
    ).toBe(20000);
    expect(
      sanitizePreferences({ loveNotes: ["vanilla"] }, options)?.budgetPhp
    ).toBeUndefined();
  });

  it("returns null for a payload that does not match the schema", () => {
    expect(sanitizePreferences({ loveNotes: "vanilla" }, options)).toBeNull();
    expect(sanitizePreferences("nope", options)).toBeNull();
  });
});
