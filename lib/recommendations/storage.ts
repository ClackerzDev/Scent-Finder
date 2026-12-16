/**
 * Browser-only preference storage for the unified `/match` flow.
 *
 * One validated canonical object lives under one versioned key. Nothing is sent
 * to the server except when the form is submitted, and the API re-validates the
 * payload. Corrupt data is removed rather than trusted.
 *
 * Migration is loss-aware: a legacy save is rewritten and read back before any
 * old key is deleted. If the browser blocks the write, the old key stays in
 * place and the next load retries.
 */

import {
  LEGACY_MATCH_KEY,
  LEGACY_QUIZ_KEY,
  mapLegacyMatchPreferences,
  mapLegacyQuizPreferences,
  mapStoredMatchPreferences,
} from "./migrate";
import type { RecommendationPreferences } from "./types";

export const PREFERENCES_STORAGE_KEY = "scent-match.match-preferences.v2";
export const ALLERGY_MIGRATION_NOTICE_KEY =
  "scent-match.migration-notice.allergy-v1";

const STORAGE_VERSION = 2;

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

function remove(storage: Storage, key: string): void {
  try {
    storage.removeItem(key);
  } catch {
    // Ignore: storage is unavailable or read-only.
  }
}

function parseJson(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function read(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key);
  } catch {
    return null;
  }
}

function setMigrationNotice(storage: Storage): void {
  try {
    storage.setItem(ALLERGY_MIGRATION_NOTICE_KEY, "1");
  } catch {
    // The notice is best-effort; matching still works without it.
  }
}

/**
 * True when a previous save moved allergy notes into the ordinary avoid list.
 * The UI reads this once and then clears it, so the explanation is shown once.
 */
export function hasAllergyMigrationNotice(): boolean {
  const storage = getStorage();
  if (!storage) return false;
  return read(storage, ALLERGY_MIGRATION_NOTICE_KEY) === "1";
}

export function clearAllergyMigrationNotice(): void {
  const storage = getStorage();
  if (!storage) return;
  remove(storage, ALLERGY_MIGRATION_NOTICE_KEY);
}

/**
 * Read and, if needed, upgrade the current key. The old value is never removed
 * before a confirmed write: `savePreferences` overwrites it only on success.
 */
function readStored(storage: Storage): RecommendationPreferences | null {
  const raw = read(storage, PREFERENCES_STORAGE_KEY);
  if (!raw) return null;

  const migrated = mapStoredMatchPreferences(parseJson(raw));
  if (!migrated) {
    // Not a usable envelope for this key. Do not trust it.
    remove(storage, PREFERENCES_STORAGE_KEY);
    return null;
  }

  if (migrated.movedAllergyNotes) setMigrationNotice(storage);

  if (migrated.converted) {
    // Best-effort upgrade in place. On failure the old value remains and the
    // next load retries, so no saved selection is lost.
    savePreferences(migrated.preferences);
  }

  return migrated.preferences;
}

/**
 * Read the pre-consolidation keys without deleting them. The caller removes
 * them only after the canonical key has been written successfully.
 */
function readLegacy(storage: Storage): {
  preferences: RecommendationPreferences | null;
  movedAllergyNotes: boolean;
} {
  const matchRaw = read(storage, LEGACY_MATCH_KEY);
  if (matchRaw !== null) {
    const migrated = mapLegacyMatchPreferences(parseJson(matchRaw));
    if (migrated) {
      return {
        preferences: migrated.preferences,
        movedAllergyNotes: migrated.movedAllergyNotes,
      };
    }
    // A malformed legacy value is not worth keeping.
    remove(storage, LEGACY_MATCH_KEY);
  }

  const quizRaw = read(storage, LEGACY_QUIZ_KEY);
  if (quizRaw !== null) {
    const migrated = mapLegacyQuizPreferences(parseJson(quizRaw));
    if (migrated) {
      return { preferences: migrated, movedAllergyNotes: false };
    }
    remove(storage, LEGACY_QUIZ_KEY);
  }

  return { preferences: null, movedAllergyNotes: false };
}

export function loadPreferences(): RecommendationPreferences | null {
  const storage = getStorage();
  if (!storage) return null;

  const stored = readStored(storage);
  if (stored) return stored;

  const legacy = readLegacy(storage);
  if (!legacy.preferences) return null;

  if (legacy.movedAllergyNotes) setMigrationNotice(storage);

  if (savePreferences(legacy.preferences)) {
    // The canonical write succeeded, so the old copies can go.
    remove(storage, LEGACY_MATCH_KEY);
    remove(storage, LEGACY_QUIZ_KEY);
  }

  // Even when storage refuses the write, this visit can use the migrated
  // answers; the legacy key stays for the next attempt.
  return legacy.preferences;
}

/** Returns false when the browser blocks or rejects the write. */
export function savePreferences(preferences: RecommendationPreferences): boolean {
  const storage = getStorage();
  if (!storage) return false;

  try {
    const envelope = {
      version: STORAGE_VERSION,
      preferences,
    };
    const serialized = JSON.stringify(envelope);
    storage.setItem(PREFERENCES_STORAGE_KEY, serialized);

    // A quota failure normally throws, but a storage shim can accept the call
    // and drop the value. Read it back before treating any legacy key as
    // replaced.
    if (read(storage, PREFERENCES_STORAGE_KEY) !== serialized) return false;

    // The canonical save is confirmed, so the superseded copies can go. This
    // also covers a submit after an earlier migration write was blocked.
    remove(storage, LEGACY_MATCH_KEY);
    remove(storage, LEGACY_QUIZ_KEY);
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
  remove(storage, ALLERGY_MIGRATION_NOTICE_KEY);
}
