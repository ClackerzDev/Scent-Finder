import { describe, expect, it } from "vitest";
import { DEV_AUTH_SECRET, resolveAuthSettings } from "./auth-config";
import { PRODUCTION_BUILD_PHASE } from "./db/runtime";

const strongSecret = "s".repeat(32);

describe("resolveAuthSettings", () => {
  it("uses development defaults when variables are missing outside production", () => {
    const settings = resolveAuthSettings({}, "development");
    expect(settings.baseURL).toBe("http://localhost:3000");
    expect(settings.secret).toBe(DEV_AUTH_SECRET);
    expect(settings.trustedOrigins).toEqual(["http://localhost:3000"]);
    expect(settings.logAuthEmails).toBe(true);
    expect(settings.resendApiKey).toBeNull();
  });

  it("normalizes the base URL to an origin", () => {
    const settings = resolveAuthSettings(
      {
        BETTER_AUTH_SECRET: strongSecret,
        BETTER_AUTH_URL: "https://scent.example/app?x=1",
      },
      "development"
    );
    expect(settings.baseURL).toBe("https://scent.example");
    expect(settings.trustedOrigins).toEqual(["https://scent.example"]);
  });

  it("rejects a short secret even outside production", () => {
    expect(() =>
      resolveAuthSettings({ BETTER_AUTH_SECRET: "short" }, "development")
    ).toThrow(/at least 32 characters/);
  });

  it("rejects a malformed base URL", () => {
    expect(() =>
      resolveAuthSettings({ BETTER_AUTH_URL: "not-a-url" }, "development")
    ).toThrow(/absolute URL/);
    expect(() =>
      resolveAuthSettings(
        { BETTER_AUTH_URL: "ftp://scent.example" },
        "development"
      )
    ).toThrow(/http or https/);
  });

  it("requires all production runtime settings", () => {
    expect(() =>
      resolveAuthSettings({}, "production", "phase-production-server")
    ).toThrow(/BETTER_AUTH_SECRET[\s\S]*BETTER_AUTH_URL[\s\S]*RESEND_API_KEY[\s\S]*AUTH_EMAIL_FROM/);
  });

  it("accepts complete production runtime settings", () => {
    const settings = resolveAuthSettings(
      {
        BETTER_AUTH_SECRET: strongSecret,
        BETTER_AUTH_URL: "https://scent.example",
        RESEND_API_KEY: "re_test",
        AUTH_EMAIL_FROM: "Scent Match <auth@scent.example>",
      },
      "production",
      "phase-production-server"
    );
    expect(settings.secret).toBe(strongSecret);
    expect(settings.logAuthEmails).toBe(false);
    expect(settings.emailFrom).toBe("Scent Match <auth@scent.example>");
  });

  it("allows the production build phase without email secrets", () => {
    const settings = resolveAuthSettings(
      {
        BETTER_AUTH_SECRET: strongSecret,
        BETTER_AUTH_URL: "https://scent.example",
      },
      "production",
      PRODUCTION_BUILD_PHASE
    );
    expect(settings.baseURL).toBe("https://scent.example");
  });
});
