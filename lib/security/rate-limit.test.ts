import { describe, expect, it } from "vitest";
import { rateLimit } from "./rate-limit";

describe("rateLimit", () => {
  it("allows a burst up to the per-window limit, then blocks", () => {
    const key = `test-${Date.now()}-${Math.random()}`;

    for (let index = 0; index < 60; index += 1) {
      expect(rateLimit(key).allowed).toBe(true);
    }

    const blocked = rateLimit(key);
    expect(blocked.allowed).toBe(false);
    expect(blocked.remaining).toBe(0);
    expect(blocked.retryAfterSeconds).toBeGreaterThan(0);
  });

  it("keys buckets independently", () => {
    const first = `test-a-${Date.now()}-${Math.random()}`;
    const second = `test-b-${Date.now()}-${Math.random()}`;

    for (let index = 0; index < 60; index += 1) rateLimit(first);

    expect(rateLimit(first).allowed).toBe(false);
    expect(rateLimit(second).allowed).toBe(true);
  });
});
