import type { Metadata } from "next";
import { getRecommendationOptions } from "@/lib/dal/recommendations";
import { MatchClient } from "./match-client";

export const metadata: Metadata = {
  title: "Match",
  description:
    "Answer a short set of preference questions and get ranked, explained fragrance matches from a curated catalog.",
};

export default async function MatchPage() {
  const options = await getRecommendationOptions();

  return <MatchClient options={options} />;
}
