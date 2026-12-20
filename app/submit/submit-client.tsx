"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { authClient } from "@/lib/auth-client";
import {
  fetchSubmissions,
  postSubmission,
  submissionFailureMessage,
} from "@/lib/submissions/client";
import {
  SUBMISSION_LIMITS,
  type SubmissionStatus,
  type UserSubmissionItem,
} from "@/lib/submissions/types";

const inputClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20";
const labelClass =
  "block text-[10px] uppercase tracking-[0.22em] text-bone/55";
const primaryButtonClass =
  "inline-flex h-11 items-center justify-center rounded-full bg-champagne px-6 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";
const secondaryButtonClass =
  "inline-flex h-11 items-center justify-center rounded-full border border-white/15 px-5 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";

function formatSubmittedAt(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return `${new Intl.DateTimeFormat("en-PH", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "UTC",
    }).format(date)} UTC`;
  } catch {
    return iso;
  }
}

function statusLabel(status: SubmissionStatus): string {
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Not accepted";
  return "Pending review";
}

function statusClass(status: SubmissionStatus): string {
  const base =
    "inline-flex h-6 items-center rounded-full border px-2.5 text-[9px] uppercase tracking-[0.16em]";
  if (status === "approved") {
    return `${base} border-emerald-300/25 bg-emerald-300/10 text-emerald-100/85`;
  }
  if (status === "rejected") {
    return `${base} border-red-300/30 bg-red-400/10 text-red-200`;
  }
  return `${base} border-amber-300/25 bg-amber-300/10 text-amber-100/85`;
}

type ListState = {
  userId: string | null;
  status: "idle" | "loading" | "ready" | "error";
  items: UserSubmissionItem[];
};

export function SubmitClient() {
  const sessionState = authClient.useSession();
  const user = sessionState.data?.user ?? null;
  const userId = user?.id ?? null;
  const userEmailVerified = user?.emailVerified ?? false;

  const [list, setList] = useState<ListState>({
    userId: null,
    status: "idle",
    items: [],
  });
  const [name, setName] = useState("");
  const [brandName, setBrandName] = useState("");
  const [notesText, setNotesText] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!userId || !userEmailVerified) return;
    const controller = new AbortController();
    let active = true;
    void fetchSubmissions({ signal: controller.signal }).then((result) => {
      if (!active) return;
      if (result.ok) {
        setList({ userId, status: "ready", items: result.data });
      } else if (result.code !== "aborted") {
        setList({ userId, status: "error", items: [] });
      }
    });
    return () => {
      active = false;
      controller.abort();
    };
  }, [userId, userEmailVerified]);

  const listState: ListState =
    !userId || !userEmailVerified
      ? { userId: null, status: "idle", items: [] }
      : list.userId === userId && list.status !== "idle"
        ? list
        : { userId, status: "loading", items: [] };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (busy) return;
    setError(null);
    setNotice(null);

    const trimmedName = name.trim();
    const trimmedBrand = brandName.trim();
    const trimmedNotes = notesText.trim();

    if (!trimmedName) {
      setError("Enter the fragrance name.");
      return;
    }
    if (trimmedName.length > SUBMISSION_LIMITS.name) {
      setError(
        `Keep the fragrance name to ${SUBMISSION_LIMITS.name} characters or fewer.`
      );
      return;
    }
    if (!trimmedBrand) {
      setError("Enter the brand name.");
      return;
    }
    if (trimmedBrand.length > SUBMISSION_LIMITS.brandName) {
      setError(
        `Keep the brand name to ${SUBMISSION_LIMITS.brandName} characters or fewer.`
      );
      return;
    }
    if (trimmedNotes.length > SUBMISSION_LIMITS.notesText) {
      setError(
        `Keep notes and context to ${SUBMISSION_LIMITS.notesText} characters or fewer.`
      );
      return;
    }
    if (!confirmed) {
      setError(
        "Confirm the information is accurate and may be shared with Scent Match editors."
      );
      return;
    }

    setBusy(true);
    const result = await postSubmission({
      name: trimmedName,
      brandName: trimmedBrand,
      notesText: trimmedNotes,
      confirmed: true,
    });
    setBusy(false);

    if (!result.ok) {
      setError(
        submissionFailureMessage(
          result,
          "We couldn't save your suggestion right now. Try again."
        )
      );
      if (result.code === "duplicate_pending" || result.code === "pending_limit") {
        void fetchSubmissions().then((refreshed) => {
          if (refreshed.ok) {
            setList({ userId, status: "ready", items: refreshed.data });
          }
        });
      }
      return;
    }

    const saved = result.data;
    setName("");
    setBrandName("");
    setNotesText("");
    setConfirmed(false);
    setNotice(`Thanks — “${saved.name}” is now waiting for review.`);
    setList((current) =>
      current.userId === userId && current.status === "ready"
        ? { userId, status: "ready", items: [saved, ...current.items] }
        : { userId, status: "ready", items: [saved] }
    );
  };

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
      <header>
        <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
          <span aria-hidden className="h-px w-10 bg-bone/30" />
          Suggest a fragrance
        </p>
        <h1 className="mt-6 text-[clamp(2.4rem,6vw,4rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
          Know one we&apos;re
          <span className="block text-champagne">missing?</span>
        </h1>
        <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
          Send a fragrance for the catalog. Suggestions from signed-in members
          with a verified email are reviewed by an editor; approved entries are
          curated by hand before they appear in the catalog.
        </p>
      </header>

      {sessionState.isPending ? (
        <div
          className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
          aria-busy="true"
          aria-label="Checking your session"
        >
          <div className="h-3 w-28 rounded bg-white/10" />
          <div className="mt-4 h-8 w-1/2 rounded bg-white/10" />
        </div>
      ) : !user ? (
        <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9">
          <h2 className="text-lg font-semibold text-bone">
            Sign in to suggest a fragrance
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-[1.75] text-bone/55">
            We ask for an account so you can see the status of your suggestions
            and we can prevent duplicate pending entries. Nothing is sent until
            you submit the form.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link
              href="/account?next=/submit"
              className={primaryButtonClass}
            >
              Sign in or create an account
            </Link>
            <Link href="/finder" className={secondaryButtonClass}>
              Browse the finder
            </Link>
          </div>
        </section>
      ) : !userEmailVerified ? (
        <section className="mt-8 rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9">
          <h2 className="text-lg font-semibold text-bone">
            Verify your email to suggest a fragrance
          </h2>
          <p className="mt-3 max-w-xl text-sm leading-[1.75] text-bone/55">
            Suggestions are available once your email address is verified. You
            can resend the verification email from your account page.
          </p>
          <div className="mt-5 flex flex-wrap gap-3">
            <Link href="/account" className={primaryButtonClass}>
              Open your account
            </Link>
            <Link href="/finder" className={secondaryButtonClass}>
              Browse the finder
            </Link>
          </div>
        </section>
      ) : (
        <div className="mt-8 space-y-6">
          <section
            aria-labelledby="suggestion-form-heading"
            className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
          >
            <h2
              id="suggestion-form-heading"
              className="text-lg font-semibold text-bone"
            >
              New suggestion
            </h2>
            <p className="mt-2 text-[11px] leading-relaxed text-bone/45">
              Up to {SUBMISSION_LIMITS.maxPendingPerUser} pending suggestions at
              a time. Duplicate pending entries for the same fragrance and brand
              are blocked.
            </p>

            <form onSubmit={handleSubmit} className="mt-6 space-y-5" noValidate>
              <div>
                <label htmlFor="suggestion-name" className={labelClass}>
                  Fragrance name
                </label>
                <input
                  id="suggestion-name"
                  type="text"
                  value={name}
                  onChange={(event) => {
                    setName(event.target.value);
                    setError(null);
                    setNotice(null);
                  }}
                  maxLength={SUBMISSION_LIMITS.name}
                  required
                  className={`mt-2 ${inputClass}`}
                  placeholder="e.g. Néroli Amara"
                />
              </div>

              <div>
                <label htmlFor="suggestion-brand" className={labelClass}>
                  Brand or house
                </label>
                <input
                  id="suggestion-brand"
                  type="text"
                  value={brandName}
                  onChange={(event) => {
                    setBrandName(event.target.value);
                    setError(null);
                    setNotice(null);
                  }}
                  maxLength={SUBMISSION_LIMITS.brandName}
                  required
                  className={`mt-2 ${inputClass}`}
                  placeholder="e.g. Maison Example"
                />
              </div>

              <div>
                <label htmlFor="suggestion-notes" className={labelClass}>
                  Notes and context (optional)
                </label>
                <textarea
                  id="suggestion-notes"
                  value={notesText}
                  onChange={(event) => {
                    setNotesText(event.target.value);
                    setError(null);
                    setNotice(null);
                  }}
                  maxLength={SUBMISSION_LIMITS.notesText}
                  rows={4}
                  className="mt-2 min-h-28 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20"
                  placeholder="Notes you know, where you tried it, or why it belongs in the catalog."
                />
                <p className="mt-1.5 text-[11px] text-bone/40">
                  {notesText.length}/{SUBMISSION_LIMITS.notesText} · Don&apos;t
                  include personal information about yourself or others.
                </p>
              </div>

              <label className="flex items-start gap-3 rounded-xl border border-white/[0.08] bg-white/[0.02] px-4 py-3">
                <input
                  type="checkbox"
                  checked={confirmed}
                  onChange={(event) => {
                    setConfirmed(event.target.checked);
                    setError(null);
                    setNotice(null);
                  }}
                  className="mt-0.5 h-4 w-4 accent-[#c9b99a]"
                />
                <span className="text-[11px] leading-relaxed text-bone/65">
                  I confirm this information is accurate and may be shared with
                  Scent Match editors for review and possible catalog use.
                </span>
              </label>

              {error ? (
                <p
                  role="alert"
                  className="rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-[11px] leading-relaxed text-red-200"
                >
                  {error}
                </p>
              ) : null}
              {notice ? (
                <p
                  role="status"
                  className="rounded-xl border border-champagne/25 bg-champagne/[0.06] px-4 py-3 text-[11px] leading-relaxed text-bone/75"
                >
                  {notice}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-3">
                <button
                  type="submit"
                  disabled={busy}
                  className={primaryButtonClass}
                >
                  {busy ? "Sending suggestion…" : "Send suggestion"}
                </button>
                <Link href="/account" className={secondaryButtonClass}>
                  Back to account
                </Link>
              </div>
            </form>
          </section>

          <section
            aria-labelledby="your-suggestions-heading"
            className="rounded-3xl border border-white/10 bg-white/[0.02] p-6 md:p-9"
          >
            <h2
              id="your-suggestions-heading"
              className="text-lg font-semibold text-bone"
            >
              Your suggestions
            </h2>

            {listState.status === "loading" ? (
              <p role="status" className="mt-4 text-[11px] text-bone/45">
                Loading your suggestions…
              </p>
            ) : null}

            {listState.status === "error" ? (
              <p
                role="alert"
                className="mt-4 rounded-xl border border-red-400/30 bg-red-400/10 px-4 py-3 text-[11px] leading-relaxed text-red-200"
              >
                We couldn&apos;t load your suggestions right now. Refresh the
                page to try again.
              </p>
            ) : null}

            {listState.status === "ready" && listState.items.length === 0 ? (
              <p className="mt-4 text-sm leading-relaxed text-bone/55">
                You haven&apos;t suggested a fragrance yet.
              </p>
            ) : null}

            {listState.status === "ready" && listState.items.length > 0 ? (
              <ul className="mt-4 space-y-3">
                {listState.items.map((item) => (
                  <li
                    key={item.id}
                    className="rounded-2xl border border-white/[0.08] bg-white/[0.015] p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="break-words text-sm font-semibold text-bone">
                          {item.name}
                        </p>
                        <p className="mt-0.5 text-[11px] uppercase tracking-[0.16em] text-champagne/80">
                          {item.brandName}
                        </p>
                      </div>
                      <span className={statusClass(item.status)}>
                        {statusLabel(item.status)}
                      </span>
                    </div>
                    {item.notesText ? (
                      <p className="mt-2 whitespace-pre-wrap break-words text-[11px] leading-relaxed text-bone/55">
                        {item.notesText}
                      </p>
                    ) : null}
                    <p className="mt-2 text-[10px] uppercase tracking-[0.16em] text-bone/40">
                      Sent {formatSubmittedAt(item.createdAt)}
                    </p>
                  </li>
                ))}
              </ul>
            ) : null}
          </section>
        </div>
      )}
    </main>
  );
}
