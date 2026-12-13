/**
 * Browser-only preference storage.
 *
 * The quiz saves one validated object under a versioned key. Nothing is sent to
 * the server except when the results page asks for recommendations, and the
 * API re-validates the payload. Corrupt or older data is removed rather than
 * trusted.
 */

import { preferencesSchema, type Preferences } from "./preferences";

export const PREFERENCES_STORAGE_KEY = "scent-match.preferences.v1";

function getStorage(): Storage | null {
  if (typeof window === "undefined") return null;
  try {
    return window.localStorage;
  } catch {
    return null;
  }
}

export function loadPreferences(): Preferences | null {
  const storage = getStorage();
  if (!storage) return null;

  let raw: string | null;
  try {
    raw = storage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    return null;
  }

  if (!raw) return null;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    try {
      storage.removeItem(PREFERENCES_STORAGE_KEY);
    } catch {
      // Ignore: storage is unavailable or read-only.
    }
    return null;
  }

  const result = preferencesSchema.safeParse(parsed);
  if (!result.success) {
    try {
      storage.removeItem(PREFERENCES_STORAGE_KEY);
    } catch {
      // Ignore: storage is unavailable or read-only.
    }
    return null;
  }

  return result.data;
}

/** Returns false when the browser blocks or rejects the write. */
export function savePreferences(preferences: Preferences): boolean {
  const storage = getStorage();
  if (!storage) return false;

  try {
    storage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(preferences));
    return true;
  } catch {
    return false;
  }
}

export function clearPreferences(): void {
  const storage = getStorage();
  if (!storage) return;
  try {
    storage.removeItem(PREFERENCES_STORAGE_KEY);
  } catch {
    // Ignore: storage is unavailable or read-only.
  }
}
