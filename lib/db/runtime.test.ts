import { describe, expect, it } from "vitest";
import {
  PRODUCTION_BUILD_PHASE,
  resolveDatabaseMode,
} from "./runtime";

describe("resolveDatabaseMode", () => {
  it("uses Postgres whenever a URL is present", () => {
    expect(
      resolveDatabaseMode({
        DATABASE_URL: "postgresql://user:pass@host/db",
        NODE_ENV: "production",
      })
    ).toBe("postgres");
  });

  it("falls back to PGlite outside production", () => {
    expect(resolveDatabaseMode({ NODE_ENV: "development" })).toBe("pglite");
    expect(resolveDatabaseMode({ NODE_ENV: "test" })).toBe("pglite");
  });

  it("refuses to fall back to PGlite in production", () => {
    expect(() => resolveDatabaseMode({ NODE_ENV: "production" })).toThrow(
      /DATABASE_URL is required in production/
    );
  });

  it("allows the production build phase so CI can prerender without secrets", () => {
    expect(
      resolveDatabaseMode({
        NODE_ENV: "production",
        NEXT_PHASE: PRODUCTION_BUILD_PHASE,
      })
    ).toBe("pglite");
  });

  it("treats a blank URL as missing", () => {
    expect(
      resolveDatabaseMode({ DATABASE_URL: "   ", NODE_ENV: "development" })
    ).toBe("pglite");
    expect(() =>
      resolveDatabaseMode({ DATABASE_URL: "   ", NODE_ENV: "production" })
    ).toThrow(/DATABASE_URL is required in production/);
  });
});
