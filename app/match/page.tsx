import type { Metadata } from "next";
import { getRecommendationOptions } from "@/lib/dal/recommendations";
import { MatchClient } from "./match-client";

export const metadata: Metadata = {
  title: "Find your match",
  description:
    "Answer four short questions about the notes, occasions, season, budget, and audience you want. Scent Match ranks the catalog and explains every match.",
};

export default async function MatchPage() {
  const options = await getRecommendationOptions();

  return <MatchClient options={options} />;
}
