import { recommendationPreferencesSchema } from "../recommendations/input";
import type { RecommendationPreferences } from "../recommendations/types";

/**
 * Shared shapes and browser fetch helpers for `/api/preferences`.
 *
 * The server DAL and the client components both use these types so the saved
 * brief keeps the same canonical `RecommendationPreferences` contract as the
 * matching endpoint and localStorage. Nothing here imports server-only code.
 */

export interface SavedPreferences {
  preferences: RecommendationPreferences;
  updatedAt: string;
}

export interface AccountPreferencesPayload {
  saved: SavedPreferences | null;
  user: {
    email: string;
  };
}

export type PreferencesRequestFailure = {
  ok: false;
  status: number;
  code: string;
  unknownNotes?: string[];
  unknownFamilies?: string[];
  unknownOccasions?: string[];
};

export type PreferencesRequestResult<T> =
  | { ok: true; data: T }
  | PreferencesRequestFailure;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parseSavedPreferences(value: unknown): SavedPreferences | null {
  if (!isRecord(value) || typeof value.updatedAt !== "string") return null;
  const parsed = recommendationPreferencesSchema.safeParse(value.preferences);
  if (!parsed.success) return null;
  return { preferences: parsed.data, updatedAt: value.updatedAt };
}

export function parseAccountPreferencesPayload(
  value: unknown
): AccountPreferencesPayload | null {
  if (!isRecord(value) || !isRecord(value.user)) return null;
  if (typeof value.user.email !== "string") return null;
  if (!("saved" in value)) return null;
  if (value.saved === null) {
    return { saved: null, user: { email: value.user.email } };
  }
  const saved = parseSavedPreferences(value.saved);
  if (!saved) return null;
  return { saved, user: { email: value.user.email } };
}

function parseSavedPreferencesEnvelope(value: unknown): SavedPreferences | null {
  if (!isRecord(value) || !("saved" in value)) return null;
  return parseSavedPreferences(value.saved);
}

function stringArray(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const items = value.filter((item): item is string => typeof item === "string");
  return items.length === value.length ? items : undefined;
}

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

async function failureFromResponse(
  response: Response
): Promise<PreferencesRequestFailure> {
  const payload = await readJson(response);
  const record = isRecord(payload) ? payload : {};
  return {
    ok: false,
    status: response.status,
    code: typeof record.error === "string" ? record.error : "request_failed",
    unknownNotes: stringArray(record.unknownNotes),
    unknownFamilies: stringArray(record.unknownFamilies),
    unknownOccasions: stringArray(record.unknownOccasions),
  };
}

export async function fetchAccountPreferences(options?: {
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<PreferencesRequestResult<AccountPreferencesPayload>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl("/api/preferences", {
      method: "GET",
      credentials: "same-origin",
      cache: "no-store",
      signal: options?.signal,
    });
    if (!response.ok) return failureFromResponse(response);
    const payload = parseAccountPreferencesPayload(await readJson(response));
    if (!payload) {
      return {
        ok: false,
        status: response.status,
        code: "invalid_response",
      };
    }
    return { ok: true, data: payload };
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      return { ok: false, status: 0, code: "aborted" };
    }
    return { ok: false, status: 0, code: "network" };
  }
}

export async function putAccountPreferences(
  preferences: RecommendationPreferences,
  options?: { fetchImpl?: typeof fetch }
): Promise<PreferencesRequestResult<SavedPreferences>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl("/api/preferences", {
      method: "PUT",
      credentials: "same-origin",
      cache: "no-store",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(preferences),
    });
    if (!response.ok) return failureFromResponse(response);
    const saved = parseSavedPreferencesEnvelope(await readJson(response));
    if (!saved) {
      return {
        ok: false,
        status: response.status,
        code: "invalid_response",
      };
    }
    return { ok: true, data: saved };
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
}

export async function deleteAccountPreferences(options?: {
  fetchImpl?: typeof fetch;
}): Promise<PreferencesRequestResult<null>> {
  const fetchImpl = options?.fetchImpl ?? fetch;
  try {
    const response = await fetchImpl("/api/preferences", {
      method: "DELETE",
      credentials: "same-origin",
      cache: "no-store",
    });
    if (!response.ok) return failureFromResponse(response);
    return { ok: true, data: null };
  } catch {
    return { ok: false, status: 0, code: "network" };
  }
}
