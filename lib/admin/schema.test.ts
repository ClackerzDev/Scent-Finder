import { afterEach, describe, expect, it, vi } from "vitest";
import { sendAdminJson } from "./client";
import {
  AUDIENCE_OPTIONS,
  LONGEVITY_PRESETS,
  SEASON_LABEL_BY_CODE,
  SILLAGE_PRESETS,
  STATUS_OPTIONS,
  slugifyBrandName,
} from "./catalog";
import {
  buildAdminPageHref,
  firstSearchParam,
  parseAdminListQuery,
  parseAdminPage,
} from "./query";
import {
  ADMIN_CATALOG_SOURCES,
  ADMIN_FRAGRANCE_STATUSES,
  adminFragranceInputSchema,
  adminUserActionSchema,
} from "./schema";

const notes = [
  { noteSlug: "bergamot", layer: "top" as const, strength: 4, dominant: true },
  { noteSlug: "rose", layer: "heart" as const, strength: 3, dominant: false },
  { noteSlug: "oud", layer: "base" as const, strength: 5, dominant: false },
];

function validInput(overrides: Record<string, unknown> = {}) {
  return {
    slug: "test-amber-oud",
    name: "Test Amber Oud",
    brandSlug: "maison-test",
    newBrandName: null,
    concentration: "Eau de Parfum",
    audience: "unisex",
    pricePhp: 4500,
    priceUpdatedAt: "2026-12-18",
    status: "published",
    seasonCode: "all",
    longevity: "Moderate (6–8 h)",
    longevityLevel: 2,
    sillage: "Moderate",
    sillageLevel: 3,
    description: "An original summary of how this fragrance smells and wears.",
    occasions: ["Daily"],
    families: [{ family: "Woody/Musky", weight: 4 }],
    notes,
    ...overrides,
  };
}

function issuePaths(input: unknown): string[] {
  const parsed = adminFragranceInputSchema.safeParse(input);
  if (parsed.success) return [];
  return parsed.error.issues.map((issue) => issue.path.join("."));
}

describe("admin fragrance schema", () => {
  it("accepts a complete input with either an existing or a new brand", () => {
    const existing = adminFragranceInputSchema.safeParse(validInput());
    expect(existing.success).toBe(true);

    const withNewBrand = adminFragranceInputSchema.safeParse(
      validInput({ brandSlug: null, newBrandName: "Maison Test" })
    );
    expect(withNewBrand.success).toBe(true);
  });

  it("rejects both or neither brand reference", () => {
    expect(
      issuePaths(
        validInput({ brandSlug: "maison-test", newBrandName: "Maison Test" })
      )
    ).toContain("brandSlug");
    expect(
      issuePaths(validInput({ brandSlug: null, newBrandName: null }))
    ).toContain("brandSlug");
  });

  it("rejects bad slugs, dates, prices, and descriptions", () => {
    expect(issuePaths(validInput({ slug: "Bad Slug" }))).toContain("slug");
    expect(issuePaths(validInput({ slug: "double--hyphen" }))).toContain(
      "slug"
    );
    expect(issuePaths(validInput({ pricePhp: 12.5 }))).toContain("pricePhp");
    expect(issuePaths(validInput({ pricePhp: 0 }))).toContain("pricePhp");
    expect(issuePaths(validInput({ priceUpdatedAt: "2026-02-30" }))).toContain(
      "priceUpdatedAt"
    );
    expect(issuePaths(validInput({ description: "too short" }))).toContain(
      "description"
    );
    expect(
      issuePaths(validInput({ audience: "not-an-audience" }))
    ).toContain("audience");
  });

  it("enforces note counts, uniqueness, layers, and a dominant note", () => {
    expect(issuePaths(validInput({ notes: notes.slice(0, 2) }))).toContain(
      "notes"
    );

    const duplicateNote = adminFragranceInputSchema.safeParse(
      validInput({
        notes: [notes[0]!, notes[0]!, notes[2]!],
      })
    );
    expect(duplicateNote.success).toBe(false);

    const noBase = adminFragranceInputSchema.safeParse(
      validInput({
        notes: [notes[0]!, notes[1]!, { ...notes[2]!, layer: "heart" }],
      })
    );
    expect(noBase.success).toBe(false);

    const noDominant = adminFragranceInputSchema.safeParse(
      validInput({
        notes: notes.map((note) => ({ ...note, dominant: false })),
      })
    );
    expect(noDominant.success).toBe(false);

    const badStrength = adminFragranceInputSchema.safeParse(
      validInput({
        notes: [{ ...notes[0]!, strength: 6 }, notes[1]!, notes[2]!],
      })
    );
    expect(badStrength.success).toBe(false);
  });

  it("enforces family weight, family/occasion limits, and uniqueness", () => {
    expect(
      issuePaths(validInput({ families: [{ family: "Fresh", weight: 6 }] }))
    ).toContain("families.0.weight");
    expect(issuePaths(validInput({ families: [] }))).toContain("families");
    expect(
      issuePaths(
        validInput({
          families: [
            { family: "Fresh", weight: 3 },
            { family: "Fresh", weight: 2 },
          ],
        })
      )
    ).toContain("families");
    expect(issuePaths(validInput({ occasions: [] }))).toContain("occasions");
    expect(issuePaths(validInput({ occasions: ["Daily", "Daily"] }))).toContain(
      "occasions"
    );
    expect(
      issuePaths(
        validInput({ occasions: ["Daily", "Office", "Date", "Evening", "Formal"] })
      )
    ).toContain("occasions");
  });

  it("rejects unknown fields and invalid enum values", () => {
    expect(issuePaths(validInput({ unexpected: true }))).not.toHaveLength(0);
    expect(issuePaths(validInput({ status: "private" }))).toContain("status");
    expect(issuePaths(validInput({ seasonCode: "winter" }))).toContain(
      "seasonCode"
    );
  });
});

describe("admin user action schema", () => {
  it("accepts only the known strict actions", () => {
    expect(adminUserActionSchema.parse({ action: "promote" })).toEqual({
      action: "promote",
    });
    expect(adminUserActionSchema.parse({ action: "demote" })).toEqual({
      action: "demote",
    });
    expect(adminUserActionSchema.parse({ action: "unban" })).toEqual({
      action: "unban",
    });
    expect(adminUserActionSchema.parse({ action: "ban" })).toEqual({
      action: "ban",
    });
    const banned = adminUserActionSchema.parse({
      action: "ban",
      reason: "  Spam  ",
    });
    expect(banned).toEqual({ action: "ban", reason: "Spam" });

    expect(
      adminUserActionSchema.safeParse({ action: "promote", role: "admin" })
        .success
    ).toBe(false);
    expect(adminUserActionSchema.safeParse({ action: "delete" }).success).toBe(
      false
    );
    expect(
      adminUserActionSchema.safeParse({ action: "ban", reason: "x".repeat(201) })
        .success
    ).toBe(false);
  });
});

describe("admin catalog helpers", () => {
  it("keeps matching-compatible presets and option labels", () => {
    expect(LONGEVITY_PRESETS.map((preset) => preset.level)).toEqual([
      1, 2, 3, 4, 5,
    ]);
    expect(SILLAGE_PRESETS.map((preset) => preset.level)).toEqual([2, 3, 4]);
    expect(SEASON_LABEL_BY_CODE).toEqual({
      all: "All season",
      warm: "Warm weather",
      cool: "Cool weather",
    });
    expect(AUDIENCE_OPTIONS.map((option) => option.value)).toEqual([
      "masculine",
      "feminine",
      "unisex",
    ]);
    expect(STATUS_OPTIONS.map((option) => option.value)).toEqual([
      "draft",
      "published",
      "archived",
    ]);
    expect(ADMIN_FRAGRANCE_STATUSES).toEqual([
      "draft",
      "published",
      "archived",
    ]);
    expect(ADMIN_CATALOG_SOURCES).toEqual(["seed", "admin"]);
  });

  it("slugifies brand names and returns empty for unusable names", () => {
    expect(slugifyBrandName("Maison Éclat Test")).toBe("maison-eclat-test");
    expect(slugifyBrandName("  Byredo  ")).toBe("byredo");
    expect(slugifyBrandName("!!!")).toBe("");
    expect(slugifyBrandName("A_B")).toBe("a-b");
  });
});

describe("admin query helpers", () => {
  it("parses search params defensively", () => {
    expect(firstSearchParam({ q: "fallback", page: "2" }, "q")).toBe(
      "fallback"
    );
    expect(firstSearchParam({ q: ["first", "second"] }, "q")).toBe("first");
    expect(firstSearchParam({}, "q")).toBe("");
    expect(parseAdminPage("2")).toBe(2);
    expect(parseAdminPage("0")).toBe(1);
    expect(parseAdminPage("-1")).toBe(1);
    expect(parseAdminPage("abc")).toBe(1);

    const parsed = parseAdminListQuery(
      {
        q: "  oud  ",
        status: "draft",
        source: "admin",
        page: "3",
      },
      { statuses: ADMIN_FRAGRANCE_STATUSES, sources: ADMIN_CATALOG_SOURCES }
    );
    expect(parsed).toEqual({
      q: "oud",
      status: "draft",
      source: "admin",
      page: 3,
    });

    const rejected = parseAdminListQuery(
      { status: "bogus", source: "bogus" },
      { statuses: ADMIN_FRAGRANCE_STATUSES, sources: ADMIN_CATALOG_SOURCES }
    );
    expect(rejected.status).toBe("");
    expect(rejected.source).toBe("");
  });

  it("builds clean pagination hrefs", () => {
    expect(buildAdminPageHref("/admin/fragrances", {}, 1)).toBe(
      "/admin/fragrances"
    );
    expect(
      buildAdminPageHref(
        "/admin/fragrances",
        { q: "oud", source: "admin", status: "" },
        2
      )
    ).toBe("/admin/fragrances?q=oud&source=admin&page=2");
    expect(
      buildAdminPageHref("/admin/fragrances", { q: "oud" }, 1)
    ).toBe("/admin/fragrances?q=oud");
  });
});

describe("admin browser fetch helper", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("returns parsed data on success and sends same-origin JSON", async () => {
    const fetchMock = vi.fn(async () => {
      return new Response(JSON.stringify({ ok: true, value: 1 }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    });
    vi.stubGlobal("fetch", fetchMock);

    const result = await sendAdminJson<{ ok: true; value: number }>(
      "/api/admin/test",
      "PATCH",
      { action: "promote" }
    );
    expect(result).toEqual({ ok: true, data: { ok: true, value: 1 } });
    expect(fetchMock).toHaveBeenCalledWith(
      "/api/admin/test",
      expect.objectContaining({
        method: "PATCH",
        credentials: "same-origin",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ action: "promote" }),
      })
    );
  });

  it("surfaces server error codes, messages, and issues", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        return new Response(
          JSON.stringify({
            error: "invalid_input",
            message: "Check the form.",
            issues: [
              { path: "slug", message: "Enter a slug." },
              null,
              { path: "name", message: "" },
            ],
          }),
          { status: 400, headers: { "content-type": "application/json" } }
        );
      })
    );

    const result = await sendAdminJson("/api/admin/test", "POST", {});
    expect(result).toEqual({
      ok: false,
      error: {
        status: 400,
        code: "invalid_input",
        message: "Check the form.",
        issues: [{ path: "slug", message: "Enter a slug." }],
      },
    });
  });

  it("uses friendly fallbacks for network failures and non-JSON errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("offline");
      })
    );
    const network = await sendAdminJson("/api/admin/test", "DELETE");
    expect(network).toMatchObject({
      ok: false,
      error: { status: 0, code: "network_error", issues: [] },
    });

    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response("not json", { status: 429 }))
    );
    const limited = await sendAdminJson("/api/admin/test", "DELETE");
    expect(limited).toMatchObject({
      ok: false,
      error: {
        status: 429,
        code: null,
        message: "Too many requests. Wait a moment, then try again.",
        issues: [],
      },
    });
  });
});
