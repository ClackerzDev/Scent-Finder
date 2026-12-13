import type { Metadata } from "next";
import { listMatchCatalog } from "@/lib/dal/catalog";
import { buildQuizOptions } from "@/lib/matching/options";
import { QuizClient } from "./quiz-client";

export const metadata: Metadata = {
  title: "The quiz",
  description:
    "Answer four short questions about the notes, occasions, season, budget, and audience you want. Scent Match ranks the catalog and explains every match.",
};

export default async function QuizPage() {
  const catalog = await listMatchCatalog();
  const options = buildQuizOptions(catalog);

  return <QuizClient options={options} />;
}
