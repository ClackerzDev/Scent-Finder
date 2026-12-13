"use client";

import { useSyncExternalStore } from "react";
import { loadPreferences, PREFERENCES_STORAGE_KEY } from "./storage";
import type { Preferences } from "./preferences";

/**
 * Read the saved quiz answers without a hydration mismatch or a setState-in-
 * effect cascade.
 *
 * The server snapshot is `undefined`, meaning "not read yet"; after hydration
 * React swaps in the client snapshot. `null` means the browser has no saved
 * answers. A cached snapshot keeps `useSyncExternalStore` stable between
 * renders, and `storage` events keep other tabs in sync.
 */

let cachedRaw: string | null | undefined;
let cachedValue: Preferences | null = null;

function getSnapshot(): Preferences | null {
  let raw: string | null;
  try {
    raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
  } catch {
    raw = null;
  }

  if (raw === cachedRaw) return cachedValue;

  cachedRaw = raw;
  cachedValue = raw === null ? null : loadPreferences();
  return cachedValue;
}

function getServerSnapshot(): undefined {
  return undefined;
}

function subscribe(onStoreChange: () => void): () => void {
  window.addEventListener("storage", onStoreChange);
  return () => window.removeEventListener("storage", onStoreChange);
}

export function useStoredPreferences(): Preferences | null | undefined {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
