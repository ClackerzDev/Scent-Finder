import type { Metadata } from "next";
import { Suspense } from "react";
import { getRecommendationOptions } from "@/lib/dal/recommendations";
import { AccountClient } from "./account-client";

export const metadata: Metadata = {
  title: "Account",
  description:
    "Sign in to save your fragrance brief, load it into Match, or manage your account. Matching stays available without an account.",
};

function AccountFallback() {
  return (
    <main
      className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16"
      aria-busy="true"
      aria-label="Loading account"
    >
      <div className="h-3 w-24 rounded bg-white/10" />
      <div className="mt-6 h-12 w-1/2 rounded bg-white/10" />
      <div className="mt-8 h-64 rounded-3xl border border-white/10 bg-white/[0.02]" />
    </main>
  );
}

export default async function AccountPage() {
  const options = await getRecommendationOptions();

  return (
    <Suspense fallback={<AccountFallback />}>
      <AccountClient options={options} />
    </Suspense>
  );
}
