import { describe, expect, it } from "vitest";
import {
  createEmptyPreferences,
  MAX_LOVED_NOTES,
  MAX_MUST_HAVE,
  PREFERENCES_VERSION,
  preferencesSchema,
} from "./preferences";

function valid(overrides: Record<string, unknown> = {}) {
  return {
    ...createEmptyPreferences(),
    lovedFamilies: ["Fresh"],
    ...overrides,
  };
}

function errorsFor(input: unknown): string[] {
  const result = preferencesSchema.safeParse(input);
  if (result.success) return [];
  return result.error.issues.map((issue) => issue.message);
}

describe("preferencesSchema", () => {
  it("accepts a complete preference set", () => {
    const result = preferencesSchema.safeParse({
      version: PREFERENCES_VERSION,
      lovedFamilies: ["Fresh", "Woody/Musky"],
      lovedNotes: ["bergamot", "vanilla"],
      mustHaveFamilies: ["Fresh"],
      mustHaveNotes: ["vanilla"],
      avoidedFamilies: ["Oud"],
      avoidedNotes: ["rose"],
      occasion: "Night Out",
      season: "Cool weather",
      maxPricePhp: 15_000,
      audience: "masculine",
    });

    expect(result.success).toBe(true);
  });

  it("fills optional fields with safe defaults", () => {
    const result = preferencesSchema.safeParse({
      version: PREFERENCES_VERSION,
      lovedFamilies: ["Fresh"],
    });

    expect(result.success).toBe(true);
    if (!result.success) return;
    expect(result.data.lovedNotes).toEqual([]);
    expect(result.data.avoidedFamilies).toEqual([]);
    expect(result.data.occasion).toBeNull();
    expect(result.data.season).toBeNull();
    expect(result.data.maxPricePhp).toBeNull();
    expect(result.data.audience).toBe("any");
  });

  it("rejects an unknown version", () => {
    expect(errorsFor(valid({ version: 2 }))).not.toEqual([]);
  });

  it("requires at least one loved family or note", () => {
    expect(errorsFor(valid({ lovedFamilies: [] }))).toContain(
      "choose at least one loved family or note"
    );
  });

  it("rejects malformed note slugs", () => {
    expect(errorsFor(valid({ lovedNotes: ["Not A Slug"] }))).not.toEqual([]);
  });

  it("rejects duplicates", () => {
    expect(errorsFor(valid({ lovedFamilies: ["Fresh", "Fresh"] }))).toContain(
      "lovedFamilies must not contain duplicates"
    );
  });

  it("requires must-haves to be loved first", () => {
    expect(errorsFor(valid({ mustHaveFamilies: ["Oud"] }))).toContain(
      "must be one of the loved families"
    );

    expect(
      errorsFor(valid({ mustHaveNotes: ["vanilla"] }))
    ).toContain("must be one of the loved notes");
  });

  it("caps must-haves at three items across families and notes", () => {
    expect(
      errorsFor(
        valid({
          lovedFamilies: ["Fresh", "Floral", "Oud"],
          lovedNotes: ["vanilla"],
          mustHaveFamilies: ["Fresh", "Floral", "Oud"],
          mustHaveNotes: ["vanilla"],
        })
      )
    ).toContain(`choose at most ${MAX_MUST_HAVE} must-have items`);
  });

  it("rejects the same family or note in both love and avoid", () => {
    expect(
      errorsFor(valid({ avoidedFamilies: ["Fresh"] }))
    ).toContain("cannot be both loved and avoided");

    expect(
      errorsFor(
        valid({ lovedNotes: ["vanilla"], avoidedNotes: ["vanilla"] })
      )
    ).toContain("cannot be both loved and avoided");
  });

  it("rejects unknown keys", () => {
    expect(errorsFor(valid({ allergy: ["nuts"] }))).not.toEqual([]);
  });

  it("rejects an out-of-range budget and audience", () => {
    expect(errorsFor(valid({ maxPricePhp: -1 }))).not.toEqual([]);
    expect(errorsFor(valid({ maxPricePhp: 1_000_001 }))).not.toEqual([]);
    expect(errorsFor(valid({ maxPricePhp: 1.5 }))).not.toEqual([]);
    expect(errorsFor(valid({ audience: "everyone" }))).not.toEqual([]);
  });

  it("caps the number of loved notes", () => {
    const tooMany = Array.from(
      { length: MAX_LOVED_NOTES + 1 },
      (_, index) => `note-${index}`
    );
    expect(errorsFor(valid({ lovedNotes: tooMany }))).not.toEqual([]);
  });

  it("returns independent arrays from createEmptyPreferences", () => {
    const first = createEmptyPreferences();
    const second = createEmptyPreferences();
    first.lovedFamilies.push("Fresh");
    expect(second.lovedFamilies).toEqual([]);
  });
});
