"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { FeedbackControls } from "@/components/feedback-controls";
import { fetchFeedback } from "@/lib/feedback/client";
import type { FragranceFeedbackInput } from "@/lib/feedback/types";

/**
 * Detail-page feedback section. It resolves whether the visitor is signed in
 * by calling `/api/feedback` on mount: signed-out and unverified visitors get
 * an explanation and a link instead of controls. Feedback is optional, so
 * failures never block the rest of the fragrance page.
 */

type PanelState =
  | { status: "loading" }
  | { status: "signed-in"; initial: FragranceFeedbackInput | null }
  | { status: "signed-out" }
  | { status: "unverified" }
  | { status: "unavailable" };

export function FeedbackPanel({
  slug,
  fragranceName,
}: {
  slug: string;
  fragranceName: string;
}) {
  const [state, setState] = useState<PanelState>({ status: "loading" });

  useEffect(() => {
    const controller = new AbortController();
    let active = true;

    void fetchFeedback({ signal: controller.signal }).then((result) => {
      if (!active) return;
      if (result.ok) {
        const item = result.data.find((entry) => entry.slug === slug);
        setState({
          status: "signed-in",
          initial: item
            ? {
                wishlist: item.wishlist,
                tried: item.tried,
                owned: item.owned,
                sentiment: item.sentiment,
              }
            : null,
        });
        return;
      }
      if (result.code === "aborted") return;
      if (result.code === "unauthorized") {
        setState({ status: "signed-out" });
      } else if (result.code === "email_not_verified") {
        setState({ status: "unverified" });
      } else {
        setState({ status: "unavailable" });
      }
    });

    return () => {
      active = false;
      controller.abort();
    };
  }, [slug]);

  const signInHref = `/account?next=${encodeURIComponent(`/scent/${slug}`)}`;

  return (
    <section
      aria-labelledby="feedback-heading"
      className="mt-10 rounded-2xl border border-white/10 bg-white/[0.02] p-5 md:p-6"
    >
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-[10px] uppercase tracking-[0.26em] text-champagne/80">
            Personal
          </p>
          <h2
            id="feedback-heading"
            className="mt-1 text-[clamp(1.4rem,2.6vw,1.8rem)] font-bold uppercase leading-none tracking-[-0.03em]"
          >
            Your feedback
          </h2>
        </div>
        {state.status === "signed-in" ? (
          <Link
            href="/match"
            className="text-[10px] uppercase tracking-[0.18em] text-bone/45 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne"
          >
            Open Match
          </Link>
        ) : null}
      </div>

      {state.status === "loading" ? (
        <p role="status" className="mt-4 text-[11px] text-bone/45">
          Checking your account…
        </p>
      ) : null}

      {state.status === "signed-in" ? (
        <div className="mt-4">
          <FeedbackControls
            key={slug}
            slug={slug}
            fragranceName={fragranceName}
            initial={state.initial}
            variant="full"
          />
        </div>
      ) : null}

      {state.status === "signed-out" ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm leading-relaxed text-bone/55">
            Sign in to keep a wishlist, mark scents tried or owned, and record
            what you think of them. Your feedback also nudges Match rankings.
          </p>
          <Link
            href={signInHref}
            className="inline-flex h-9 items-center justify-center rounded-full border border-white/15 px-4 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
          >
            Sign in to save feedback
          </Link>
        </div>
      ) : null}

      {state.status === "unverified" ? (
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-xl text-sm leading-relaxed text-bone/55">
            Verify your email address to save feedback to your account.
          </p>
          <Link
            href="/account"
            className="inline-flex h-9 items-center justify-center rounded-full border border-white/15 px-4 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne"
          >
            Verify email
          </Link>
        </div>
      ) : null}

      {state.status === "unavailable" ? (
        <p role="status" className="mt-4 text-[11px] leading-relaxed text-bone/45">
          Feedback is unavailable right now. Refresh to try again.
        </p>
      ) : null}
    </section>
  );
}
