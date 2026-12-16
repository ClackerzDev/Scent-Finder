import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recommendationPreferencesSchema } from "./input";
import { LEGACY_MATCH_KEY, LEGACY_QUIZ_KEY } from "./migrate";
import {
  ALLERGY_MIGRATION_NOTICE_KEY,
  clearAllergyMigrationNotice,
  clearPreferences,
  hasAllergyMigrationNotice,
  loadPreferences,
  PREFERENCES_STORAGE_KEY,
  savePreferences,
} from "./storage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();
  failSetForKey: string | null = null;
  dropSetForKey: string | null = null;

  get length(): number {
    return this.values.size;
  }

  clear(): void {
    this.values.clear();
  }

  getItem(key: string): string | null {
    return this.values.get(key) ?? null;
  }

  key(index: number): string | null {
    return [...this.values.keys()][index] ?? null;
  }

  removeItem(key: string): void {
    this.values.delete(key);
  }

  setItem(key: string, value: string): void {
    if (this.failSetForKey === key) throw new Error("quota");
    if (this.dropSetForKey === key) return;
    this.values.set(key, value);
  }

  raw(key: string): string | null {
    return this.values.get(key) ?? null;
  }
}

const slugs = (prefix: string, count: number): string[] =>
  Array.from(
    { length: count },
    (_, index) => `${prefix}-${String(index + 1).padStart(2, "0")}`
  );

let storage: MemoryStorage;

beforeEach(() => {
  storage = new MemoryStorage();
  vi.stubGlobal("window", { localStorage: storage });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const preferences = recommendationPreferencesSchema.parse({
  loveNotes: ["vanilla"],
  avoidNotes: ["oud"],
  requiredNotes: ["rose"],
  families: ["Floral"],
  avoidFamilies: ["Oud"],
  budgetPhp: 15000,
  season: "warm",
});

describe("preference storage", () => {
  it("round-trips one canonical object under the v2 key", () => {
    expect(savePreferences(preferences)).toBe(true);
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toContain('"version":2');
    expect(loadPreferences()).toEqual(preferences);
  });

  it("removes a corrupt envelope instead of trusting it", () => {
    storage.setItem(PREFERENCES_STORAGE_KEY, "{not json");
    expect(loadPreferences()).toBeNull();
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
  });

  it("removes an envelope with the wrong version or shape", () => {
    storage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ version: 1, preferences })
    );
    expect(loadPreferences()).toBeNull();

    storage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({ version: 2, preferences: { loveNotes: ["Vanilla"] } })
    );
    expect(loadPreferences()).toBeNull();
  });

  it("migrates the old long-form key and deletes it after the write", () => {
    storage.setItem(
      LEGACY_MATCH_KEY,
      JSON.stringify({
        version: 1,
        preferences: {
          ...preferences,
          allergyNotes: ["bergamot"],
        },
      })
    );

    const restored = loadPreferences();
    expect(restored?.avoidNotes).toEqual(["oud", "bergamot"]);
    expect(restored).not.toHaveProperty("allergyNotes");
    expect(storage.getItem(LEGACY_MATCH_KEY)).toBeNull();
    expect(hasAllergyMigrationNotice()).toBe(true);
  });

  it("migrates the old quiz key, including family exclusions", () => {
    storage.setItem(
      LEGACY_QUIZ_KEY,
      JSON.stringify({
        version: 1,
        lovedFamilies: ["Floral"],
        lovedNotes: ["vanilla", "rose"],
        mustHaveFamilies: ["Floral"],
        mustHaveNotes: ["vanilla"],
        avoidedFamilies: ["Oud"],
        avoidedNotes: ["oud"],
        occasion: "Office",
        season: "Cool weather",
        maxPricePhp: 12000,
        audience: "unisex",
      })
    );

    expect(loadPreferences()).toMatchObject({
      loveNotes: ["rose"],
      requiredNotes: ["vanilla"],
      avoidNotes: ["oud"],
      families: [],
      avoidFamilies: ["Oud"],
      requiredFamilies: ["Floral"],
      occasions: ["Office"],
      season: "cool",
      budgetPhp: 12000,
    });
    expect(storage.getItem(LEGACY_QUIZ_KEY)).toBeNull();
  });

  it("upgrades a previous v2 save in place and flags the allergy move", () => {
    storage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        preferences: {
          ...preferences,
          avoidNotes: slugs("avoid", 8),
          allergyNotes: slugs("allergy", 8),
        },
      })
    );

    const restored = loadPreferences();

    expect(restored?.avoidNotes).toHaveLength(16);
    expect(restored).not.toHaveProperty("allergyNotes");
    expect(storage.raw(PREFERENCES_STORAGE_KEY)).not.toContain("allergyNotes");
    expect(hasAllergyMigrationNotice()).toBe(true);
  });

  it("does not flag a migration when the old allergy bucket was empty", () => {
    storage.setItem(
      PREFERENCES_STORAGE_KEY,
      JSON.stringify({
        version: 2,
        preferences: { ...preferences, allergyNotes: [] },
      })
    );

    expect(loadPreferences()).toMatchObject(preferences);
    expect(hasAllergyMigrationNotice()).toBe(false);
  });

  it("keeps a legacy key when the canonical write fails", () => {
    storage.setItem(
      LEGACY_QUIZ_KEY,
      JSON.stringify({
        version: 1,
        lovedFamilies: ["Floral"],
        lovedNotes: ["vanilla"],
        avoidedFamilies: ["Oud"],
        avoidedNotes: ["oud"],
      })
    );
    storage.failSetForKey = PREFERENCES_STORAGE_KEY;

    const restored = loadPreferences();
    expect(restored?.loveNotes).toEqual(["vanilla"]);
    expect(restored?.avoidFamilies).toEqual(["Oud"]);
    expect(storage.raw(LEGACY_QUIZ_KEY)).not.toBeNull();
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();

    storage.failSetForKey = null;
    expect(loadPreferences()?.loveNotes).toEqual(["vanilla"]);
    expect(storage.getItem(LEGACY_QUIZ_KEY)).toBeNull();
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).not.toBeNull();
  });

  it("keeps a previous v2 value when the in-place upgrade fails", () => {
    const original = JSON.stringify({
      version: 2,
      preferences: { ...preferences, allergyNotes: ["bergamot"] },
    });
    storage.setItem(PREFERENCES_STORAGE_KEY, original);
    storage.failSetForKey = PREFERENCES_STORAGE_KEY;

    const restored = loadPreferences();
    expect(restored?.avoidNotes).toEqual(["oud", "bergamot"]);
    expect(storage.raw(PREFERENCES_STORAGE_KEY)).toBe(original);

    storage.failSetForKey = null;
    expect(loadPreferences()?.avoidNotes).toEqual(["oud", "bergamot"]);
    expect(storage.raw(PREFERENCES_STORAGE_KEY)).not.toContain("allergyNotes");
  });

  it("clears v2, both legacy keys, and the notice", () => {
    storage.setItem(PREFERENCES_STORAGE_KEY, "x");
    storage.setItem(LEGACY_MATCH_KEY, "x");
    storage.setItem(LEGACY_QUIZ_KEY, "x");
    storage.setItem(ALLERGY_MIGRATION_NOTICE_KEY, "1");

    clearPreferences();

    expect(storage.length).toBe(0);
    expect(hasAllergyMigrationNotice()).toBe(false);
  });

  it("consumes the allergy notice once", () => {
    storage.setItem(ALLERGY_MIGRATION_NOTICE_KEY, "1");
    expect(hasAllergyMigrationNotice()).toBe(true);
    clearAllergyMigrationNotice();
    expect(hasAllergyMigrationNotice()).toBe(false);
  });

  it("reports a blocked write instead of throwing", () => {
    storage.failSetForKey = PREFERENCES_STORAGE_KEY;
    expect(savePreferences(preferences)).toBe(false);
  });

  it("treats a silently dropped write as a failure and keeps legacy data", () => {
    storage.setItem(LEGACY_QUIZ_KEY, "legacy");
    storage.dropSetForKey = PREFERENCES_STORAGE_KEY;

    expect(savePreferences(preferences)).toBe(false);
    expect(storage.getItem(PREFERENCES_STORAGE_KEY)).toBeNull();
    expect(storage.getItem(LEGACY_QUIZ_KEY)).toBe("legacy");
  });

  it("removes superseded legacy keys after a confirmed save", () => {
    storage.setItem(LEGACY_MATCH_KEY, "legacy-match");
    storage.setItem(LEGACY_QUIZ_KEY, "legacy-quiz");

    expect(savePreferences(preferences)).toBe(true);
    expect(storage.getItem(LEGACY_MATCH_KEY)).toBeNull();
    expect(storage.getItem(LEGACY_QUIZ_KEY)).toBeNull();
  });
});
