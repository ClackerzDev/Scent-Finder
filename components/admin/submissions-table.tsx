"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { sendAdminJson } from "@/lib/admin/client";
import { formatAdminTimestamp } from "@/lib/admin/format";
import {
  adminErrorTextClass,
  adminPillClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
  adminTextareaClass,
} from "@/lib/admin/ui";
import type {
  AdminSubmissionAction,
  AdminSubmissionItem,
  SubmissionStatus,
} from "@/lib/submissions/types";

type Notice = {
  tone: "success" | "error";
  message: string;
  signInRequired?: boolean;
};

function statusTone(
  status: SubmissionStatus
): "warning" | "success" | "danger" {
  if (status === "approved") return "success";
  if (status === "rejected") return "danger";
  return "warning";
}

function statusLabel(status: SubmissionStatus): string {
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Rejected";
  return "Pending";
}

export function AdminSubmissionsTable({
  items,
}: {
  items: AdminSubmissionItem[];
}) {
  const router = useRouter();
  const [busy, setBusy] = useState<number | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [notes, setNotes] = useState<Record<number, string>>({});

  const review = async (
    item: AdminSubmissionItem,
    action: AdminSubmissionAction
  ) => {
    if (busy !== null) return;
    const reviewNote = (notes[item.id] ?? "").trim();
    setBusy(item.id);
    setNotice(null);
    const result = await sendAdminJson<{
      ok: boolean;
      changed: boolean;
      status: SubmissionStatus;
    }>(`/api/admin/submissions/${item.id}`, "PATCH", {
      action,
      ...(reviewNote ? { reviewNote } : {}),
    });
    setBusy(null);

    if (!result.ok) {
      setNotice({
        tone: "error",
        message: result.error.message,
        signInRequired:
          result.error.status === 401 ||
          (result.error.status === 403 && result.error.code === "forbidden"),
      });
      if (result.error.status === 404 || result.error.status === 409) {
        router.refresh();
      }
      return;
    }

    setNotes((current) => {
      const next = { ...current };
      delete next[item.id];
      return next;
    });
    setNotice({
      tone: "success",
      message:
        action === "approve"
          ? `Approved “${item.name}” by ${item.brandName}.`
          : `Rejected “${item.name}” by ${item.brandName}.`,
    });
    router.refresh();
  };

  return (
    <div>
      {notice ? (
        <div
          role={notice.tone === "error" ? "alert" : "status"}
          className={`mb-4 rounded-xl border px-4 py-3 text-[11px] leading-relaxed ${
            notice.tone === "error"
              ? "border-red-400/30 bg-red-400/10 text-red-200"
              : "border-champagne/25 bg-champagne/[0.06] text-bone/75"
          }`}
        >
          <p>{notice.message}</p>
          {notice.signInRequired ? (
            <Link
              href="/account?next=/admin/submissions"
              className="mt-2 inline-flex text-[10px] uppercase tracking-[0.18em] text-champagne underline underline-offset-4"
            >
              Sign in as admin
            </Link>
          ) : null}
        </div>
      ) : null}

      <ul className="space-y-4">
        {items.map((item) => {
          const rowBusy = busy === item.id;
          const anyBusy = busy !== null;
          const isPending = item.status === "pending";
          return (
            <li
              key={item.id}
              className="rounded-2xl border border-white/[0.08] bg-white/[0.015] p-4 md:p-5"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[10px] uppercase tracking-[0.22em] text-bone/45">
                    Suggestion #{item.id}
                  </p>
                  <h2 className="mt-1 break-words text-base font-semibold text-bone">
                    {item.name}
                  </h2>
                  <p className="mt-0.5 text-[11px] uppercase tracking-[0.18em] text-champagne/80">
                    {item.brandName}
                  </p>
                </div>
                <span className={adminPillClass(statusTone(item.status))}>
                  {statusLabel(item.status)}
                </span>
              </div>

              {item.notesText ? (
                <div className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3">
                  <p className="text-[9px] uppercase tracking-[0.22em] text-bone/40">
                    Notes &amp; context
                  </p>
                  <p className="mt-1.5 whitespace-pre-wrap break-words text-[12px] leading-relaxed text-bone/75">
                    {item.notesText}
                  </p>
                </div>
              ) : null}

              <dl className="mt-3 flex flex-wrap gap-x-6 gap-y-1.5 text-[11px] text-bone/50">
                <div className="flex gap-2">
                  <dt className="text-bone/40">Submitted by</dt>
                  <dd className="break-all text-bone/70">
                    {item.submitter
                      ? `${item.submitter.email}${
                          item.submitter.name ? ` (${item.submitter.name})` : ""
                        }`
                      : "Deleted account"}
                  </dd>
                </div>
                <div className="flex gap-2">
                  <dt className="text-bone/40">Submitted</dt>
                  <dd>{formatAdminTimestamp(item.createdAt)}</dd>
                </div>
                {item.reviewedAt ? (
                  <div className="flex gap-2">
                    <dt className="text-bone/40">Reviewed</dt>
                    <dd>{formatAdminTimestamp(item.reviewedAt)}</dd>
                  </div>
                ) : null}
              </dl>

              {!isPending && item.reviewNote ? (
                <p className="mt-3 rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-[11px] leading-relaxed text-bone/65">
                  <span className="block text-[9px] uppercase tracking-[0.22em] text-bone/40">
                    Review note
                  </span>
                  <span className="mt-1 block whitespace-pre-wrap break-words">
                    {item.reviewNote}
                  </span>
                </p>
              ) : null}

              {isPending ? (
                <div className="mt-4 border-t border-white/[0.07] pt-4">
                  <label
                    htmlFor={`review-note-${item.id}`}
                    className="block text-[10px] uppercase tracking-[0.22em] text-bone/55"
                  >
                    Review note (optional)
                  </label>
                  <textarea
                    id={`review-note-${item.id}`}
                    value={notes[item.id] ?? ""}
                    onChange={(event) =>
                      setNotes((current) => ({
                        ...current,
                        [item.id]: event.target.value,
                      }))
                    }
                    maxLength={500}
                    rows={2}
                    placeholder="Internal note stored with this decision"
                    className={`mt-2 min-h-20 ${adminTextareaClass}`}
                    disabled={anyBusy}
                  />
                  {notes[item.id] && notes[item.id].length > 500 ? (
                    <p className={adminErrorTextClass}>
                      Keep the review note to 500 characters or fewer.
                    </p>
                  ) : null}
                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void review(item, "approve")}
                      disabled={anyBusy}
                      className={`${adminPrimaryButtonClass} h-9 px-4`}
                    >
                      {rowBusy ? "Working…" : "Approve"}
                    </button>
                    <button
                      type="button"
                      onClick={() => void review(item, "reject")}
                      disabled={anyBusy}
                      className={`${adminSecondaryButtonClass} h-9 px-4`}
                    >
                      {rowBusy ? "Working…" : "Reject"}
                    </button>
                    <Link
                      href={`/admin/fragrances/new?submission=${item.id}`}
                      className={`${adminSecondaryButtonClass} h-9 px-4`}
                    >
                      Create fragrance
                    </Link>
                  </div>
                </div>
              ) : item.status === "approved" ? (
                <div className="mt-4 border-t border-white/[0.07] pt-4">
                  <Link
                    href={`/admin/fragrances/new?submission=${item.id}`}
                    className={`${adminSecondaryButtonClass} h-9 px-4`}
                  >
                    Create fragrance from suggestion
                  </Link>
                </div>
              ) : null}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
