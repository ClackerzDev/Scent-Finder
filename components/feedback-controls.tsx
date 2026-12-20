"use client";

import { useState } from "react";
import {
  deleteFeedback,
  feedbackFailureMessage,
  putFeedback,
} from "@/lib/feedback/client";
import {
  EMPTY_FEEDBACK,
  FEEDBACK_SENTIMENT_LABELS,
  hasAnyFeedback,
  type FeedbackSentiment,
  type FragranceFeedbackInput,
} from "@/lib/feedback/types";

/**
 * Personal feedback controls for one fragrance.
 *
 * Changes save immediately (PUT, or DELETE when every signal is cleared) and
 * revert on failure. The component never supplies a user id; the API resolves
 * ownership from the session cookie. `onChanged` fires after the server
 * confirms the new state so `/match` can re-rank with fresh results.
 */

type FlagKey = "wishlist" | "tried" | "owned";

const FLAGS: { key: FlagKey; label: string; compactLabel: string }[] = [
  { key: "wishlist", label: "Wishlist", compactLabel: "Wishlist" },
  { key: "tried", label: "Tried", compactLabel: "Tried" },
  { key: "owned", label: "Owned", compactLabel: "Owned" },
];

const SENTIMENTS: FeedbackSentiment[] = ["love", "like", "dislike"];

function sameFeedback(
  a: FragranceFeedbackInput,
  b: FragranceFeedbackInput
): boolean {
  return (
    a.wishlist === b.wishlist &&
    a.tried === b.tried &&
    a.owned === b.owned &&
    a.sentiment === b.sentiment
  );
}

export function FeedbackControls({
  slug,
  fragranceName,
  initial,
  variant = "full",
  onChanged,
}: {
  slug: string;
  fragranceName: string;
  initial: FragranceFeedbackInput | null;
  variant?: "full" | "compact";
  onChanged?: (next: FragranceFeedbackInput | null) => void;
}) {
  const [value, setValue] = useState<FragranceFeedbackInput>(
    initial ?? EMPTY_FEEDBACK
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const compact = variant === "compact";

  const commit = async (next: FragranceFeedbackInput) => {
    if (busy || sameFeedback(next, value)) return;
    const previous = value;
    const shouldStore = hasAnyFeedback(next);
    setValue(next);
    setError(null);
    setNotice(null);
    setBusy(true);

    const result = shouldStore
      ? await putFeedback(slug, next)
      : await deleteFeedback(slug);
    setBusy(false);

    if (!result.ok) {
      setValue(previous);
      setError(
        feedbackFailureMessage(
          result,
          shouldStore
            ? "We couldn't save your feedback right now. Try again."
            : "We couldn't clear your feedback right now. Try again."
        )
      );
      return;
    }

    if (
      shouldStore &&
      "data" in result &&
      "wishlist" in result.data
    ) {
      const saved = result.data;
      const confirmed: FragranceFeedbackInput = {
        wishlist: saved.wishlist,
        tried: saved.tried,
        owned: saved.owned,
        sentiment: saved.sentiment,
      };
      setValue(confirmed);
      onChanged?.(confirmed);
    } else {
      onChanged?.(null);
    }
    setNotice(shouldStore ? "Feedback saved." : "Feedback cleared.");
  };

  const toggleFlag = (key: FlagKey) => {
    void commit({ ...value, [key]: !value[key] });
  };

  const toggleSentiment = (sentiment: FeedbackSentiment) => {
    void commit({
      ...value,
      sentiment: value.sentiment === sentiment ? null : sentiment,
    });
  };

  const chipClass = (active: boolean) => {
    const base = compact
      ? "inline-flex h-7 items-center rounded-full border px-2.5 text-[9px] uppercase tracking-[0.14em] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-45"
      : "inline-flex h-9 items-center rounded-full border px-4 text-[10px] uppercase tracking-[0.16em] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-45";
    return `${base} ${
      active
        ? "border-champagne/60 bg-champagne/15 text-champagne"
        : "border-white/10 text-bone/60 hover:border-bone/35 hover:text-bone"
    }`;
  };

  const controls = (
    <div className={compact ? "space-y-2" : "space-y-4"}>
      <div
        role="group"
        aria-label={`Wishlist, tried, and owned for ${fragranceName}`}
        className="flex flex-wrap gap-2"
      >
        {FLAGS.map((flag) => (
          <button
            key={flag.key}
            type="button"
            aria-pressed={value[flag.key]}
            onClick={() => toggleFlag(flag.key)}
            disabled={busy}
            className={chipClass(value[flag.key])}
          >
            {compact ? flag.compactLabel : flag.label}
          </button>
        ))}
      </div>

      <div
        role="group"
        aria-label={`Scent impression of ${fragranceName}`}
        className="flex flex-wrap gap-2"
      >
        {SENTIMENTS.map((sentiment) => (
          <button
            key={sentiment}
            type="button"
            aria-pressed={value.sentiment === sentiment}
            onClick={() => toggleSentiment(sentiment)}
            disabled={busy}
            className={chipClass(value.sentiment === sentiment)}
          >
            {FEEDBACK_SENTIMENT_LABELS[sentiment]}
          </button>
        ))}
      </div>

      <div aria-live="polite">
        {busy ? (
          <p
            className={`${
              compact ? "text-[10px]" : "text-[11px]"
            } text-bone/45`}
          >
            Saving…
          </p>
        ) : null}
        {error ? (
          <p
            role="alert"
            className={`${
              compact ? "text-[10px]" : "text-[11px]"
            } leading-relaxed text-red-300`}
          >
            {error}
          </p>
        ) : null}
        {!busy && !error && notice ? (
          <p
            className={`${
              compact ? "text-[10px]" : "text-[11px]"
            } text-bone/45`}
          >
            {notice}
          </p>
        ) : null}
      </div>
    </div>
  );

  if (compact) {
    return (
      <div className="relative mt-4 border-t border-white/[0.07] pt-3">
        <p className="mb-2 text-[9px] uppercase tracking-[0.22em] text-bone/40">
          Your feedback
        </p>
        {controls}
      </div>
    );
  }

  return (
    <div>
      <p className="text-sm leading-relaxed text-bone/55">
        Keep track of {fragranceName}. Wishlist nudges a scent up in Match;
        tried, owned, and dislike nudge it down. Love and like are kept for your
        records.
      </p>
      <div className="mt-4">{controls}</div>
    </div>
  );
}
