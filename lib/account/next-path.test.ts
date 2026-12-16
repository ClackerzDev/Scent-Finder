import { describe, expect, it } from "vitest";
import { safeNextPath } from "./next-path";

describe("safeNextPath", () => {
  it("accepts internal paths with query strings and fragments", () => {
    expect(safeNextPath("/match")).toBe("/match");
    expect(safeNextPath("/match?step=2#notes")).toBe("/match?step=2#notes");
    expect(safeNextPath("/account?next=/match")).toBe("/account?next=/match");
  });

  it("trims surrounding whitespace", () => {
    expect(safeNextPath("  /match  ")).toBe("/match");
  });

  it("rejects empty or non-path values", () => {
    expect(safeNextPath(null)).toBeNull();
    expect(safeNextPath(undefined)).toBeNull();
    expect(safeNextPath("")).toBeNull();
    expect(safeNextPath("match")).toBeNull();
    expect(safeNextPath("javascript:alert(1)")).toBeNull();
    expect(safeNextPath("https://example.com/match")).toBeNull();
  });

  it("rejects protocol-relative and backslash tricks", () => {
    expect(safeNextPath("//evil.example")).toBeNull();
    expect(safeNextPath("///evil.example")).toBeNull();
    expect(safeNextPath("/\\evil.example")).toBeNull();
    expect(safeNextPath("/\\/evil.example")).toBeNull();
  });

  it("rejects control characters", () => {
    expect(safeNextPath("/match\n")).toBeNull();
    expect(safeNextPath("/ma\ttch")).toBeNull();
    expect(safeNextPath("/match\u0000")).toBeNull();
  });

  it("normalizes dot segments within the same origin", () => {
    expect(safeNextPath("/finder/../match")).toBe("/match");
  });
});
