/**
 * Browser-only preference storage for the unified `/match` flow.
 *
 * One validated canonical object lives under one versioned key. Nothing is sent
 * to the server except when the form is submitted, and the API re-validates the
 * payload. Corrupt data is removed rather than trusted.
 */

import { recommendationPreferencesSchema } from "./input";
import {
  LEGACY_MATCH_KEY,
  LEGACY_QUIZ_KEY,
  mapLegacyMatchPreferences,
  mapLegacyQuizPreferences,
} from "./migrate";
import type { RecommendationPreferences } from "./types";

export const PREFERENCES_STORAGE_KEY = "scent-match.match-preferences.v2";

const STORAGE_VERSION = 2;

interface StoredEnvelope {
  version: typeof STORAGE_VERSION;
  preferences: unknown;
}

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function parseEnvelope(raw: string): RecommendationPreferences | null {
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }

  if (
    typeof value !== "object" ||
    value === null ||
    (value as { version?: unknown }).version !== STORAGE_VERSION ||
    !("preferences" in value)
  ) {
    return null;
  }

  const parsed = recommendationPreferencesSchema.safeParse(
    (value as StoredEnvelope).preferences
  );
  return parsed.success ? parsed.data : null;
}

function remove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore: storage is unavailable or read-only.
  }
}

/**
 * Move a pre-merge save into the canonical key. Returns null when neither old
 * key holds a usable object. Unknown slugs are handled later by
 * `sanitizePreferences`, which has the live catalog.
 */
function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function migrateLegacy(storage: Storage): RecommendationPreferences | null {
  let raw: string | null;
  try {
    raw = storage.getItem(LEGACY_MATCH_KEY);
  } catch {
    raw = null;
  }

  if (raw) {
    const migrated = mapLegacyMatchPreferences(parseJson(raw));
    remove(storage, LEGACY_MATCH_KEY);
    if (migrated) return migrated;
  }

  try {
    raw = storage.getItem(LEGACY_QUIZ_KEY);
  } catch {
    raw = null;
  }

  if (raw) {
    const migrated = mapLegacyQuizPreferences(parseJson(raw));
    remove(storage, LEGACY_QUIZ_KEY);
    if (migrated) return migrated;
  }

  return null;
}

export function loadPreferences(): RecommendationPreferences | null {
  const storage = getStorage();
  if (!storage) return null;

  let raw: string | null;
  try {
    raw = storage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    return null;
  }

  if (raw) {
    const parsed = parseEnvelope(raw);
    if (parsed) return parsed;
    remove(storage, PREFERENCES_STORAGE_KEY);
    return null;
  }

  let migrated: RecommendationPreferences | null = null;
  try {
    migrated = migrateLegacy(storage);
  } catch {
    // A malformed legacy value is not worth keeping.
    migrated = null;
  }

  if (migrated) {
    savePreferences(migrated);
    return migrated;
  }

  return null;
}

/** Returns false when the browser blocks or rejects the write. */
export function savePreferences(preferences: RecommendationPreferences): boolean {
  const storage = getStorage();
  if (!storage) return false;

  try {
    const envelope: StoredEnvelope = {
      version: STORAGE_VERSION,
      preferences,
    };
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(envelope));
    return true;
  } catch {
    return false;
  }
}

export function clearPreferences(): void {
  const storage = getStorage();
  if (!storage) return;

  remove(storage, PREFERENCES_STORAGE_KEY);
  remove(storage, LEGACY_MATCH_KEY);
  remove(storage, LEGACY_QUIZ_KEY);
}
