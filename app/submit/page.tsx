import type { Metadata } from "next";
import { SubmitClient } from "./submit-client";

export const metadata: Metadata = {
  title: "Suggest a fragrance — Scent Match",
  description:
    "Suggest a fragrance for the Scent Match catalog. Signed-in members with a verified email can send suggestions for review.",
};

export default function SubmitPage() {
  return <SubmitClient />;
}
