import { describe, expect, it } from "vitest";
import {
  MAX_BUDGET_PHP,
  recommendationPreferencesSchema,
  recommendationRequestSchema,
} from "./input";

const empty = {};

describe("recommendationPreferencesSchema", () => {
  it("fills safe defaults for an empty payload", () => {
    const parsed = recommendationPreferencesSchema.parse(empty);
    expect(parsed).toMatchObject({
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
    });
  });

  it("rejects unknown fields instead of silently ignoring them", () => {
    const result = recommendationPreferencesSchema.safeParse({
      ...empty,
      admin: true,
    });
    expect(result.success).toBe(false);
  });

  it("rejects duplicate notes within one bucket", () => {
    const result = recommendationPreferencesSchema.safeParse({
      loveNotes: ["vanilla", "vanilla"],
    });
    expect(result.success).toBe(false);
  });

  it("rejects a note appearing in two buckets", () => {
    const result = recommendationPreferencesSchema.safeParse({
      loveNotes: ["vanilla"],
      allergyNotes: ["vanilla"],
    });
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues[0].message).toContain("both loved and allergy");
    }
  });

  it("rejects note names instead of slugs", () => {
    const result = recommendationPreferencesSchema.safeParse({
      loveNotes: ["Tonka Bean"],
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
});

describe("recommendationRequestSchema", () => {
  it("rejects filters-only requests that cannot rank anything", () => {
    const result = recommendationRequestSchema.safeParse({
      avoidNotes: ["musk"],
      budgetPhp: 5000,
    });
    expect(result.success).toBe(false);
  });

  it("accepts a request with at least one taste preference", () => {
    const result = recommendationRequestSchema.safeParse({
      loveNotes: ["vanilla"],
    });
    expect(result.success).toBe(true);
  });
});
