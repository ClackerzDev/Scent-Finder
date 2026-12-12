import { describe, expect, it } from "vitest";
import { seedCatalog } from "../../data/seed/catalog";
import { seedCatalogSchema, validateCatalog } from "./schema";

describe("seed catalog", () => {
  const parsed = seedCatalogSchema.safeParse(seedCatalog);

  it("matches the seed schema", () => {
    expect(parsed.success, parsed.success ? "" : JSON.stringify(parsed.error.issues)).toBe(
      true
    );
  });

  if (!parsed.success) return;

  const catalog = parsed.data;

  it("has no cross-reference problems", () => {
    expect(validateCatalog(catalog).errors).toEqual([]);
  });

  it("ships the 25-fragrance launch catalog", () => {
    expect(catalog.fragrances).toHaveLength(25);
  });

  it("stores whole-peso prices as positive integers", () => {
    for (const fragrance of catalog.fragrances) {
      expect(Number.isInteger(fragrance.pricePhp)).toBe(true);
      expect(fragrance.pricePhp).toBeGreaterThan(0);
    }
  });

  it("covers every note family in the finder", () => {
    const families = new Set(catalog.fragrances.flatMap((f) => f.families));
    expect([...families].sort()).toEqual([
      "Floral",
      "Fresh",
      "Oud",
      "Warm/Sweet",
      "Woody/Musky",
    ]);
  });

  it("gives every fragrance at least one occasion and a full pyramid", () => {
    for (const fragrance of catalog.fragrances) {
      expect(fragrance.occasions.length).toBeGreaterThan(0);
      for (const layer of ["top", "heart", "base"] as const) {
        expect(
          fragrance.notes.some((note) => note.layer === layer),
          `${fragrance.slug} is missing ${layer} notes`
        ).toBe(true);
      }
    }
  });

  it("keeps prices dated", () => {
    for (const fragrance of catalog.fragrances) {
      expect(fragrance.priceUpdatedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});
