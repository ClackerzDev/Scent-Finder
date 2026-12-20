import { z } from "zod";

/**
 * Personal fragrance feedback shared by the UI, API routes, DAL, and scorer.
 *
 * This module is dependency-free (no database, no `server-only`, no Node APIs)
 * so client components and the pure ranking function can import the same
 * contract.
 */

export const FEEDBACK_SENTIMENTS = ["love", "like", "dislike"] as const;
export type FeedbackSentiment = (typeof FEEDBACK_SENTIMENTS)[number];

export interface FragranceFeedbackInput {
  wishlist: boolean;
  tried: boolean;
  owned: boolean;
  sentiment: FeedbackSentiment | null;
}

export const EMPTY_FEEDBACK: FragranceFeedbackInput = {
  wishlist: false,
  tried: false,
  owned: false,
  sentiment: null,
};

export const fragranceFeedbackInputSchema = z
  .object({
    wishlist: z.boolean(),
    tried: z.boolean(),
    owned: z.boolean(),
    sentiment: z.enum(FEEDBACK_SENTIMENTS).nullable(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (
      !value.wishlist &&
      !value.tried &&
      !value.owned &&
      value.sentiment === null
    ) {
      ctx.addIssue({
        code: "custom",
        path: ["wishlist"],
        message: "Choose at least one feedback option.",
      });
    }
  });

export function hasAnyFeedback(value: FragranceFeedbackInput): boolean {
  return (
    value.wishlist ||
    value.tried ||
    value.owned ||
    value.sentiment !== null
  );
}

export interface FragranceFeedbackItem extends FragranceFeedbackInput {
  fragranceId: number;
  slug: string;
  name: string;
  brand: string;
  updatedAt: string;
}

export type FeedbackRankingInput = Pick<
  FragranceFeedbackInput,
  "wishlist" | "tried" | "owned" | "sentiment"
>;

/**
 * Feedback-aware ranking layer on top of the unchanged `rules-v2` base score.
 *
 * - Wishlist: +4 points and exempt from the tried/owned penalty.
 * - Tried or owned (not wishlisted): -8 points once, even if both are set.
 * - Dislike: -10 points.
 * - Love / like are stored and exported but do not change the score in v1.
 *
 * The adjustment is added to the rounded base percentage before the 20% floor,
 * 99% cap, sort, and 10-result limit run.
 */
export const FEEDBACK_ADJUSTMENT_VERSION = "feedback-v1";

export const FEEDBACK_SCORE_ADJUSTMENTS = {
  wishlist: 4,
  triedOrOwned: -8,
  dislike: -10,
} as const;

export function feedbackScoreAdjustment(
  feedback: FeedbackRankingInput
): number {
  let adjustment = 0;

  if (feedback.wishlist) {
    adjustment += FEEDBACK_SCORE_ADJUSTMENTS.wishlist;
  } else if (feedback.tried || feedback.owned) {
    adjustment += FEEDBACK_SCORE_ADJUSTMENTS.triedOrOwned;
  }

  if (feedback.sentiment === "dislike") {
    adjustment += FEEDBACK_SCORE_ADJUSTMENTS.dislike;
  }

  return adjustment;
}

export const FEEDBACK_SENTIMENT_LABELS: Record<FeedbackSentiment, string> = {
  love: "Love",
  like: "Like",
  dislike: "Dislike",
};
