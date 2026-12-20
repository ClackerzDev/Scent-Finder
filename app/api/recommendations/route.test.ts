import { beforeEach, describe, expect, it, vi } from "vitest";
import type { RecommendationCandidate } from "../../../lib/recommendations/types";

const mocks = vi.hoisted(() => ({
  getSessionUser: vi.fn(),
  getFeedbackRankingMap: vi.fn(),
  getRecommendationOptions: vi.fn(),
  listRecommendationCandidates: vi.fn(),
}));

vi.mock("../../../lib/auth", () => ({
  getSessionUser: mocks.getSessionUser,
}));

vi.mock("../../../lib/dal/feedback", () => ({
  getFeedbackRankingMap: mocks.getFeedbackRankingMap,
}));

vi.mock("../../../lib/dal/recommendations", () => ({
  getRecommendationOptions: mocks.getRecommendationOptions,
  listRecommendationCandidates: mocks.listRecommendationCandidates,
}));

import { POST } from "./route";

const note = {
  slug: "vanilla",
  name: "Vanilla",
  layer: "base" as const,
  isDominant: false,
};

const strong: RecommendationCandidate = {
  id: 1,
  slug: "strong-vanilla",
  name: "Strong Vanilla",
  brand: "Test House",
  concentration: "Eau de Parfum",
  audience: "unisex",
  pricePhp: 1500,
  priceUpdatedAt: "2026-12-18",
  description: "Synthetic fixture used only by the recommendations route test.",
  season: "All season",
  seasonCode: "all",
  longevity: "Long-lasting (8–10 h)",
  longevityLevel: 3,
  sillage: "Moderate",
  sillageLevel: 3,
  occasions: ["Daily"],
  families: [{ name: "Warm/Sweet", weight: 5 }],
  notes: [{ ...note, strength: 4, isDominant: false }],
};

const softer: RecommendationCandidate = {
  ...strong,
  id: 2,
  slug: "softer-vanilla",
  name: "Softer Vanilla",
  notes: [{ ...note, strength: 3, isDominant: true }],
};

const options = {
  notes: [
    {
      slug: "vanilla",
      name: "Vanilla",
      families: ["Warm/Sweet"],
      aliases: [],
    },
  ],
  families: ["Warm/Sweet"],
  occasions: ["Daily"],
  fragranceCount: 2,
  priceMin: 1500,
  priceMax: 1500,
};

const validBody = { loveNotes: ["vanilla"] };

let ipCounter = 0;
function nextIp(): string {
  ipCounter += 1;
  return `192.0.2.${ipCounter % 240}.${Math.floor(ipCounter / 240) + 1}`;
}

function request(body: unknown = validBody): Request {
  return new Request("http://localhost:3000/api/recommendations", {
    method: "POST",
    headers: {
      host: "localhost:3000",
      origin: "http://localhost:3000",
      "content-type": "application/json",
      "x-forwarded-for": nextIp(),
    },
    body: JSON.stringify(body),
  });
}

async function json(response: Response): Promise<Record<string, unknown>> {
  return (await response.json()) as Record<string, unknown>;
}

beforeEach(() => {
  vi.clearAllMocks();
  mocks.getSessionUser.mockResolvedValue(null);
  mocks.getFeedbackRankingMap.mockResolvedValue(new Map());
  mocks.getRecommendationOptions.mockResolvedValue(options);
  mocks.listRecommendationCandidates.mockResolvedValue([strong, softer]);
});

describe("POST /api/recommendations feedback personalization", () => {
  it("keeps anonymous responses unchanged", async () => {
    const response = await POST(request());
    expect(response.status).toBe(200);
    const body = await json(response);
    expect(body.algorithmVersion).toBe("rules-v2");
    expect(body.feedbackApplied).toBeUndefined();
    expect(body.feedbackAdjustmentVersion).toBeUndefined();
    const results = body.results as { fragrance: { name: string }; matchPercent: number }[];
    expect(results.map((r) => [r.fragrance.name, r.matchPercent])).toEqual([
      ["Strong Vanilla", 80],
      ["Softer Vanilla", 75],
    ]);
    expect(mocks.getFeedbackRankingMap).not.toHaveBeenCalled();
  });

  it("applies a verified user's own feedback before ranking", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      email: "person@example.com",
      emailVerified: true,
    });
    mocks.getFeedbackRankingMap.mockResolvedValue(
      new Map([
        [1, { wishlist: false, tried: false, owned: false, sentiment: "dislike" }],
      ])
    );

    const response = await POST(request());
    expect(response.status).toBe(200);
    const body = await json(response);
    expect(mocks.getFeedbackRankingMap).toHaveBeenCalledWith("user-1");
    expect(body.feedbackApplied).toBe(true);
    expect(body.feedbackAdjustmentVersion).toBe("feedback-v1");
    const results = body.results as { fragrance: { name: string }; matchPercent: number }[];
    expect(results.map((r) => [r.fragrance.name, r.matchPercent])).toEqual([
      ["Softer Vanilla", 75],
      ["Strong Vanilla", 70],
    ]);
  });

  it("ignores unverified sessions and falls back to anonymous matching", async () => {
    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      email: "person@example.com",
      emailVerified: false,
    });

    const response = await POST(request());
    expect(response.status).toBe(200);
    const body = await json(response);
    expect(mocks.getFeedbackRankingMap).not.toHaveBeenCalled();
    expect(body.feedbackApplied).toBeUndefined();
    const results = body.results as { fragrance: { name: string }; matchPercent: number }[];
    expect(results.map((r) => r.fragrance.name)).toEqual([
      "Strong Vanilla",
      "Softer Vanilla",
    ]);
  });

  it("falls back to anonymous matching when auth or the feedback lookup fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.getSessionUser.mockRejectedValueOnce(new Error("auth down"));
    const authFailed = await POST(request());
    expect(authFailed.status).toBe(200);
    expect((await json(authFailed)).feedbackApplied).toBeUndefined();

    mocks.getSessionUser.mockResolvedValue({
      id: "user-1",
      email: "person@example.com",
      emailVerified: true,
    });
    mocks.getFeedbackRankingMap.mockRejectedValueOnce(new Error("db down"));
    const feedbackFailed = await POST(request());
    expect(feedbackFailed.status).toBe(200);
    const body = await json(feedbackFailed);
    expect(body.feedbackApplied).toBeUndefined();
    const results = body.results as { fragrance: { name: string } }[];
    expect(results.map((r) => r.fragrance.name)).toEqual([
      "Strong Vanilla",
      "Softer Vanilla",
    ]);
    vi.restoreAllMocks();
  });
});
