import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { AdminFragranceForm } from "@/components/admin/fragrance-form";
import { getAdminCatalogOptions } from "@/lib/admin/fragrances-dal";
import { getAdminSubmission } from "@/lib/admin/submissions-dal";
import type { AdminSubmissionPrefill } from "@/lib/admin/types";
import {
  adminPanelClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "New fragrance" };

type SearchParams = Promise<{ [key: string]: string | string[] | undefined }>;

function parseSubmissionParam(
  params: { [key: string]: string | string[] | undefined }
): number | null {
  const raw = params.submission;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== "string" || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

async function NewFragranceBody({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const access = await getAdminPageAccess();
  if (access.status !== "ok") {
    return (
      <AdminGateBoundary
        status={access.status}
        nextPath="/admin/fragrances/new"
      />
    );
  }

  const params = await searchParams;
  const submissionId = parseSubmissionParam(params);

  let options;
  let prefill: AdminSubmissionPrefill | null = null;
  try {
    const db = await getDb();
    const [catalogOptions, submission] = await Promise.all([
      getAdminCatalogOptions(db),
      submissionId !== null ? getAdminSubmission(db, submissionId) : null,
    ]);
    options = catalogOptions;
    if (submission) {
      prefill = {
        id: submission.id,
        name: submission.name,
        brandName: submission.brandName,
        notesText: submission.notesText,
      };
    }
  } catch (error) {
    console.error(
      "[admin] failed to load catalog options:",
      error instanceof Error ? error.message : "unknown error"
    );
    return (
      <main className="mx-auto w-full max-w-4xl px-6 py-12 md:px-10 md:py-16">
        <p role="alert" className={adminPanelClass}>
          We couldn&apos;t load the fragrance form right now. Refresh to try
          again.
        </p>
        <Link
          href="/admin/fragrances"
          className={`${adminTextButtonClass} mt-4`}
        >
          Back to catalog
        </Link>
      </main>
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-12 md:px-10 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            Admin · Catalog
          </p>
          <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
            New <span className="text-champagne">fragrance.</span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-[1.75] text-bone/55">
            New entries are owned by admins, so `db:seed` will not overwrite or
            delete them. Notes and families come from the existing catalog
            vocabulary.
          </p>
        </div>
        <Link href="/admin/fragrances" className={adminSecondaryButtonClass}>
          Back to catalog
        </Link>
      </header>

      {prefill ? (
        <section
          aria-labelledby="submission-reference-heading"
          className={`mt-8 ${adminPanelClass}`}
        >
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <p className="text-[10px] uppercase tracking-[0.26em] text-champagne/80">
                Prefilled from suggestion #{prefill.id}
              </p>
              <h2
                id="submission-reference-heading"
                className="mt-2 text-sm font-semibold text-bone"
              >
                {prefill.name} · {prefill.brandName}
              </h2>
            </div>
            <Link
              href="/admin/submissions"
              className={adminTextButtonClass}
            >
              Back to submissions
            </Link>
          </div>
          {prefill.notesText ? (
            <p className="mt-3 whitespace-pre-wrap break-words rounded-xl border border-white/[0.07] bg-white/[0.02] px-3.5 py-3 text-[12px] leading-relaxed text-bone/70">
              {prefill.notesText}
            </p>
          ) : null}
          <p className="mt-3 text-[11px] leading-relaxed text-bone/45">
            Name and brand are prefilled from the suggestion. Verify the
            details and curate every other field yourself before saving.
          </p>
        </section>
      ) : submissionId !== null ? (
        <p
          role="status"
          className="mt-8 rounded-xl border border-amber-300/25 bg-amber-300/10 px-4 py-3 text-[11px] leading-relaxed text-amber-100/85"
        >
          Suggestion #{submissionId} could not be found, so the form starts
          empty.
        </p>
      ) : null}

      <div className="mt-8">
        <AdminFragranceForm
          key={prefill ? `new-${prefill.id}` : "new"}
          mode="create"
          options={options}
          record={null}
          today={today}
          prefill={prefill}
        />
      </div>
    </main>
  );
}

export default function AdminNewFragrancePage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Loading fragrance form" />}>
      <NewFragranceBody searchParams={searchParams} />
    </Suspense>
  );
}
