import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { AdminSubmissionsTable } from "@/components/admin/submissions-table";
import {
  type AdminSearchParams,
  buildAdminPageHref,
  parseAdminListQuery,
} from "@/lib/admin/query";
import {
  ADMIN_SUBMISSION_PAGE_SIZE,
  getAdminSubmissionCounts,
  listAdminSubmissions,
  type AdminSubmissionStatusFilter,
} from "@/lib/admin/submissions-dal";
import {
  adminInputClass,
  adminPanelClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "Submissions" };

type SearchParams = Promise<AdminSearchParams>;

const STATUS_TABS: {
  value: AdminSubmissionStatusFilter;
  label: string;
}[] = [
  { value: "pending", label: "Pending" },
  { value: "approved", label: "Approved" },
  { value: "rejected", label: "Rejected" },
  { value: "all", label: "All" },
];

function parseStatusFilter(raw: string): AdminSubmissionStatusFilter {
  return raw === "approved" ||
    raw === "rejected" ||
    raw === "all" ||
    raw === "pending"
    ? raw
    : "pending";
}

function Pagination({
  q,
  status,
  page,
  pageCount,
  total,
}: {
  q: string;
  status: AdminSubmissionStatusFilter;
  page: number;
  pageCount: number;
  total: number;
}) {
  if (pageCount <= 1) {
    return (
      <p className="mt-4 text-[11px] text-bone/45">
        {total} {total === 1 ? "suggestion" : "suggestions"}
      </p>
    );
  }
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[11px] text-bone/45">
        {total} suggestions · Page {page} of {pageCount}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={buildAdminPageHref(
              "/admin/submissions",
              { q, status },
              page - 1
            )}
            className={adminSecondaryButtonClass}
          >
            Previous
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={`${adminSecondaryButtonClass} pointer-events-none opacity-35`}
          >
            Previous
          </span>
        )}
        {page < pageCount ? (
          <Link
            href={buildAdminPageHref(
              "/admin/submissions",
              { q, status },
              page + 1
            )}
            className={adminSecondaryButtonClass}
          >
            Next
          </Link>
        ) : (
          <span
            aria-disabled="true"
            className={`${adminSecondaryButtonClass} pointer-events-none opacity-35`}
          >
            Next
          </span>
        )}
      </div>
    </div>
  );
}

async function SubmissionsBody({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const access = await getAdminPageAccess();
  if (access.status !== "ok") {
    return (
      <AdminGateBoundary status={access.status} nextPath="/admin/submissions" />
    );
  }

  const params = await searchParams;
  const parsed = parseAdminListQuery(params, {
    statuses: ["pending", "approved", "rejected", "all"],
  });
  const q = parsed.q;
  const status = parseStatusFilter(parsed.status || "pending");
  const page = parsed.page;

  let data;
  let counts;
  try {
    const db = await getDb();
    [data, counts] = await Promise.all([
      listAdminSubmissions(db, {
        q,
        status,
        page,
        pageSize: ADMIN_SUBMISSION_PAGE_SIZE,
      }),
      getAdminSubmissionCounts(db),
    ]);
  } catch (error) {
    console.error(
      "[admin] failed to load submissions:",
      error instanceof Error ? error.message : "unknown error"
    );
    return (
      <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
        <p role="alert" className={adminPanelClass}>
          We couldn&apos;t load suggestions right now. Refresh to try again.
        </p>
      </main>
    );
  }

  const totalAll =
    counts.pending + counts.approved + counts.rejected;

  const tabCount = (value: AdminSubmissionStatusFilter): number => {
    if (value === "all") return totalAll;
    return counts[value];
  };

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            Admin · Submissions
          </p>
          <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
            Scent <span className="text-champagne">suggestions.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-[1.75] text-bone/55">
            Review fragrances members have suggested. Approving or rejecting
            records your decision and optional note in the audit log. Approved
            suggestions can be used to prefill a new catalog entry, which an
            admin still curates field by field.
          </p>
        </div>
        <Link
          href="/admin/fragrances/new"
          className={adminSecondaryButtonClass}
        >
          New fragrance
        </Link>
      </header>

      <section className={`mt-8 ${adminPanelClass}`}>
        <div
          role="navigation"
          aria-label="Filter suggestions by status"
          className="flex flex-wrap gap-2"
        >
          {STATUS_TABS.map((tab) => {
            const active = tab.value === status;
            return (
              <Link
                key={tab.value}
                href={buildAdminPageHref("/admin/submissions", {
                  q,
                  status: tab.value === "pending" ? "" : tab.value,
                }, 1)}
                aria-current={active ? "page" : undefined}
                className={
                  active
                    ? "inline-flex h-8 items-center rounded-full bg-champagne px-3.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-ink"
                    : "inline-flex h-8 items-center rounded-full border border-white/10 px-3.5 text-[10px] uppercase tracking-[0.16em] text-bone/60 transition hover:border-bone/30 hover:text-bone"
                }
              >
                {tab.label}
                <span
                  className={`ml-2 tabular-nums ${
                    active ? "text-ink/65" : "text-bone/40"
                  }`}
                >
                  {tabCount(tab.value)}
                </span>
              </Link>
            );
          })}
        </div>

        <form
          action="/admin/submissions"
          method="get"
          className="mt-5 flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          {status !== "pending" ? (
            <input type="hidden" name="status" value={status} />
          ) : null}
          <div className="min-w-0 flex-1">
            <label
              htmlFor="submission-search"
              className="block text-[10px] uppercase tracking-[0.22em] text-bone/55"
            >
              Search suggestions
            </label>
            <input
              id="submission-search"
              name="q"
              type="search"
              defaultValue={q}
              maxLength={120}
              placeholder="Fragrance, brand, notes, or submitter"
              className={`mt-2 ${adminInputClass}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={adminPrimaryButtonClass}>
              Search
            </button>
            {q ? (
              <Link
                href={buildAdminPageHref("/admin/submissions", {
                  status: status === "pending" ? "" : status,
                }, 1)}
                className={adminTextButtonClass}
              >
                Clear
              </Link>
            ) : null}
          </div>
        </form>
      </section>

      <section className={`mt-6 ${adminPanelClass}`}>
        {data.items.length === 0 ? (
          <p className="text-sm leading-relaxed text-bone/55">
            {q
              ? `No suggestions match “${q}”.`
              : status === "pending"
                ? "No suggestions are waiting for review."
                : status === "all"
                  ? "No suggestions have been submitted yet."
                  : `No ${status} suggestions yet.`}
          </p>
        ) : (
          <AdminSubmissionsTable items={data.items} />
        )}
        <Pagination
          q={q}
          status={status}
          page={data.page}
          pageCount={data.pageCount}
          total={data.total}
        />
      </section>
    </main>
  );
}

export default function AdminSubmissionsPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Loading admin submissions" />}>
      <SubmissionsBody searchParams={searchParams} />
    </Suspense>
  );
}
