import type { Metadata } from "next";
import { ResultsClient } from "./results-client";

export const metadata: Metadata = {
  title: "Your matches",
  description:
    "Your ranked fragrance matches, with the notes and reasons behind every score.",
  robots: { index: false, follow: false },
};

export default function QuizResultsPage() {
  return <ResultsClient />;
}
