import { describe, expect, it } from "vitest";
import {
  MAX_BUDGET_PHP,
  PREFERENCE_LIMITS,
  recommendationPreferencesSchema,
  recommendationRequestSchema,
} from "./input";

const empty = {};

const slugs = (prefix: string, count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => `${prefix}-${String(index + 1).padStart(2, "0")}`
  );

describe("recommendationPreferencesSchema", () => {
  it("fills safe defaults for an empty payload", () => {
    const parsed = recommendationPreferencesSchema.parse(empty);
    expect(parsed).toMatchObject({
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
    });
    expect(parsed).not.toHaveProperty("allergyNotes");
  });

  it("rejects unknown fields instead of silently ignoring them", () => {
    const result = recommendationPreferencesSchema.safeParse({
      ...empty,
      admin: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects the removed allergy bucket", () => {
    const result = recommendationPreferencesSchema.safeParse({
      allergyNotes: ["rose"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicate notes within one bucket", () => {
    const result = recommendationPreferencesSchema.safeParse({
      loveNotes: ["vanilla", "vanilla"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicate families within one bucket", () => {
    const result = recommendationPreferencesSchema.safeParse({
      avoidFamilies: ["Oud", "Oud"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a note appearing in two buckets", () => {
    const result = recommendationPreferencesSchema.safeParse({
      loveNotes: ["vanilla"],
      avoidNotes: ["vanilla"],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain("both loved and avoided");
    }
  });

  it("rejects a family appearing in two buckets", () => {
    const result = recommendationPreferencesSchema.safeParse({
      families: ["Floral"],
      requiredFamilies: ["Floral"],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain(
        "both loved and required"
      );
    }
  });

  it("rejects note names instead of slugs", () => {
    const result = recommendationPreferencesSchema.safeParse({
      loveNotes: ["Tonka Bean"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a family that is not in the curated enum", () => {
    const result = recommendationPreferencesSchema.safeParse({
      avoidFamilies: ["Gourmand"],
    });
    expect(result.success).toBe(false);
  });

  it("enforces the budget bounds", () => {
    expect(
      recommendationPreferencesSchema.safeParse({ budgetPhp: 0 }).success
    ).toBe(false);
    expect(
      recommendationPreferencesSchema.safeParse({
        budgetPhp: MAX_BUDGET_PHP + 1,
      }).success
    ).toBe(false);
    expect(
      recommendationPreferencesSchema.safeParse({ budgetPhp: 5000 }).success
    ).toBe(true);
  });

  it("accepts the raised legacy limits and rejects one more", () => {
    expect(
      recommendationPreferencesSchema.safeParse({
        loveNotes: slugs("love", PREFERENCE_LIMITS.loveNotes),
        avoidNotes: slugs("avoid", PREFERENCE_LIMITS.avoidNotes),
        requiredNotes: slugs("must", PREFERENCE_LIMITS.requiredNotes),
      }).success
    ).toBe(true);

    expect(
      recommendationPreferencesSchema.safeParse({
        loveNotes: slugs("love", PREFERENCE_LIMITS.loveNotes + 1),
      }).success
    ).toBe(false);
    expect(
      recommendationPreferencesSchema.safeParse({
        avoidNotes: slugs("avoid", PREFERENCE_LIMITS.avoidNotes + 1),
      }).success
    ).toBe(false);
  });
});

describe("recommendationRequestSchema", () => {
  it("rejects filters-only requests that cannot rank anything", () => {
    const result = recommendationRequestSchema.safeParse({
      avoidNotes: ["musk"],
      budgetPhp: 5000,
    });
    expect(result.success).toBe(false);
  });

  it("rejects required families alone because they add no ranking signal", () => {
    const result = recommendationRequestSchema.safeParse({
      requiredFamilies: ["Oud"],
      avoidFamilies: ["Fresh"],
    });
    expect(result.success).toBe(false);
  });

  it("accepts a request with at least one taste preference", () => {
    expect(
      recommendationRequestSchema.safeParse({
        loveNotes: ["vanilla"],
      }).success
    ).toBe(true);
    expect(
      recommendationRequestSchema.safeParse({
        requiredNotes: ["vanilla"],
      }).success
    ).toBe(true);
    expect(
      recommendationRequestSchema.safeParse({
        families: ["Floral"],
      }).success
    ).toBe(true);
  });
});
