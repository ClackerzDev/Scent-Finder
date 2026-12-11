import { describe, expect, it } from "vitest";
import { CURRENCY, formatPrice } from "./config";

describe("formatPrice", () => {
  it("formats whole pesos with the Philippine peso symbol", () => {
    expect(formatPrice(1499)).toBe("₱1,499");
  });

  it("formats zero", () => {
    expect(formatPrice(0)).toBe("₱0");
  });

  it("uses PHP as the configured currency", () => {
    expect(CURRENCY).toBe("PHP");
  });
});
