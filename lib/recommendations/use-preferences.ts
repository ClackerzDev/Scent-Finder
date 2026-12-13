"use client";

import { useSyncExternalStore } from "react";
import { loadPreferences, PREFERENCES_STORAGE_KEY } from "./storage";
import type { RecommendationPreferences } from "./types";

/**
 * Read the saved answers without a hydration mismatch or a setState-in-effect
 * cascade.
 *
 * The server snapshot is `undefined`, meaning "not read yet"; after hydration
 * React swaps in the client snapshot. `null` means the browser has no saved
 * answers. A cached snapshot keeps `useSyncExternalStore` stable between
 * renders, and `storage` events keep other tabs in sync.
 */

let cachedRaw: string | null | undefined;
let cachedValue: RecommendationPreferences | null = null;

function getSnapshot(): RecommendationPreferences | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    raw = null;
  }

  if (raw !== cachedRaw) {
    cachedRaw = raw;
    // `loadPreferences` also performs the one-time legacy migration, which is
    // why this does not simply parse `raw`.
    cachedValue = loadPreferences();
  }

  return cachedValue;
}

function getServerSnapshot(): undefined {
  return undefined;
}

function subscribe(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export function useStoredPreferences():
  | RecommendationPreferences
  | null
  | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
