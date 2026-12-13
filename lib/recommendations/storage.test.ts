import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { recommendationPreferencesSchema } from "./input";
import {
  LEGACY_MATCH_KEY,
  LEGACY_QUIZ_KEY,
} from "./migrate";
import {
  clearPreferences,
  loadPreferences,
  PREFERENCES_STORAGE_KEY,
  savePreferences,
} from "./storage";

class MemoryStorage implements Storage {
  private values = new Map<string, string>();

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
    this.values.set(key, value);
  }
}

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
  allergyNotes: ["rose"],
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

  it("migrates the old long-form key and deletes it", () => {
    storage.setItem(
      LEGACY_MATCH_KEY,
      JSON.stringify({ version: 1, preferences })
    );

    expect(loadPreferences()).toEqual(preferences);
    expect(storage.getItem(LEGACY_MATCH_KEY)).toBeNull();
    expect(loadPreferences()).toEqual(preferences);
  });

  it("migrates the old quiz key into canonical preferences", () => {
    storage.setItem(
      LEGACY_QUIZ_KEY,
      JSON.stringify({
        version: 1,
        lovedNotes: ["vanilla", "rose"],
        mustHaveNotes: ["vanilla"],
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
      occasions: ["Office"],
      season: "cool",
      budgetPhp: 12000,
    });
    expect(storage.getItem(LEGACY_QUIZ_KEY)).toBeNull();
  });

  it("clears v2 and both legacy keys", () => {
    storage.setItem(PREFERENCES_STORAGE_KEY, "x");
    storage.setItem(LEGACY_MATCH_KEY, "x");
    storage.setItem(LEGACY_QUIZ_KEY, "x");

    clearPreferences();

    expect(storage.length).toBe(0);
  });

  it("reports a blocked write instead of throwing", () => {
    vi.stubGlobal("window", {
      localStorage: {
        ...new MemoryStorage(),
        setItem: () => {
          throw new Error("quota");
        },
      },
    });

    expect(savePreferences(preferences)).toBe(false);
  });
});
