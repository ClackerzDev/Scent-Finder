import { describe, expect, it } from "vitest";
import { clientKey, isSameOrigin } from "./origin";

describe("isSameOrigin", () => {
  it("allows non-browser requests without an Origin header", () => {
    expect(isSameOrigin(null, "example.com")).toBe(true);
    expect(isSameOrigin(null, null)).toBe(true);
  });

  it("accepts a matching host and port", () => {
    expect(isSameOrigin("https://example.com", "example.com")).toBe(true);
    expect(
      isSameOrigin("http://localhost:3000", "localhost:3000")
    ).toBe(true);
  });

  it("compares hosts case-insensitively", () => {
    expect(isSameOrigin("https://Example.COM", "EXAMPLE.com")).toBe(true);
  });

  it("rejects a different host or port", () => {
    expect(isSameOrigin("https://evil.example", "example.com")).toBe(false);
    expect(
      isSameOrigin("http://example.com:3000", "example.com:4000")
    ).toBe(false);
  });

  it("rejects a missing Host or a malformed Origin", () => {
    expect(isSameOrigin("https://example.com", null)).toBe(false);
    expect(isSameOrigin("null", "example.com")).toBe(false);
    expect(isSameOrigin("not a url", "example.com")).toBe(false);
  });
});

describe("clientKey", () => {
  it("prefers x-real-ip", () => {
    const headers = new Headers({
      "x-real-ip": "203.0.113.9",
      "x-forwarded-for": "198.51.100.4, 203.0.113.9",
    });
    expect(clientKey(headers)).toBe("203.0.113.9");
  });

  it("falls back to the first forwarded address", () => {
    const headers = new Headers({
      "x-forwarded-for": " 198.51.100.4 , 203.0.113.9",
    });
    expect(clientKey(headers)).toBe("198.51.100.4");
  });

  it("uses a shared bucket when no forwarding header is present", () => {
    expect(clientKey(new Headers())).toBe("unknown");
    expect(clientKey(new Headers({ "x-forwarded-for": " , " }))).toBe(
      "unknown"
    );
  });

  it("refuses an oversized key", () => {
    expect(clientKey(new Headers({ "x-real-ip": "1".repeat(129) }))).toBe(
      "unknown"
    );
  });
});
