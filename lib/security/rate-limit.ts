import "server-only";
import { createHash } from "node:crypto";

/**
 * Best-effort in-memory rate limit for the public recommendation endpoint.
 *
 * This protects a single Node process from a trivial request flood. It is not a
 * distributed limiter: serverless instances and multi-region deployments do not
 * share the map. Production should put a durable limiter (or Turnstile) in front
 * of the API; this layer is defense in depth, not the only control.
 *
 * Keys are hashed before storage so raw client IPs are not retained in memory.
 */

const WINDOW_MS = 60_000;
const LIMIT = 60;
const MAX_BUCKETS = 2_000;

interface Bucket {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, Bucket>();

export interface RateLimitResult {
  allowed: boolean;
  retryAfterSeconds: number;
  remaining: number;
}

function prune(now: number): void {
  for (const [key, bucket] of buckets) {
    if (bucket.resetAt <= now) buckets.delete(key);
  }

  while (buckets.size > MAX_BUCKETS) {
    const oldest = buckets.keys().next().value;
    if (oldest === undefined) break;
    buckets.delete(oldest);
  }
}

export function rateLimit(key: string): RateLimitResult {
  const now = Date.now();
  const id = createHash("sha256").update(key).digest("hex").slice(0, 16);

  let bucket = buckets.get(id);
  if (!bucket || bucket.resetAt <= now) {
    bucket = { count: 0, resetAt: now + WINDOW_MS };
    buckets.set(id, bucket);
  }

  if (bucket.count >= LIMIT) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((bucket.resetAt - now) / 1000)
      ),
      remaining: 0,
    };
  }

  bucket.count += 1;

  if (buckets.size > MAX_BUCKETS) prune(now);

  return {
    allowed: true,
    retryAfterSeconds: 0,
    remaining: LIMIT - bucket.count,
  };
}
