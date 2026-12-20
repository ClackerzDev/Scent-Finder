import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { AdminUsersTable } from "@/components/admin/users-table";
import {
  type AdminSearchParams,
  buildAdminPageHref,
  firstSearchParam,
  parseAdminPage,
} from "@/lib/admin/query";
import {
  adminInputClass,
  adminPanelClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { listAdminUsers } from "@/lib/admin/users-dal";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "Users" };

type SearchParams = Promise<AdminSearchParams>;

function Pagination({
  q,
  page,
  pageCount,
  total,
}: {
  q: string;
  page: number;
  pageCount: number;
  total: number;
}) {
  if (pageCount <= 1) {
    return (
      <p className="mt-4 text-[11px] text-bone/45">
        {total} {total === 1 ? "account" : "accounts"}
      </p>
    );
  }
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
      <p className="text-[11px] text-bone/45">
        {total} accounts · Page {page} of {pageCount}
      </p>
      <div className="flex items-center gap-2">
        {page > 1 ? (
          <Link
            href={buildAdminPageHref("/admin/users", { q }, page - 1)}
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
            href={buildAdminPageHref("/admin/users", { q }, page + 1)}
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

async function UsersBody({ searchParams }: { searchParams: SearchParams }) {
  const access = await getAdminPageAccess();
  if (access.status !== "ok") {
    return <AdminGateBoundary status={access.status} nextPath="/admin/users" />;
  }

  const params = await searchParams;
  const q = firstSearchParam(params, "q").trim().slice(0, 120);
  const page = parseAdminPage(firstSearchParam(params, "page"));

  let data;
  try {
    const db = await getDb();
    data = await listAdminUsers(db, { q, page });
  } catch (error) {
    console.error(
      "[admin] failed to load users:",
      error instanceof Error ? error.message : "unknown error"
    );
    return (
      <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
        <p role="alert" className={adminPanelClass}>
          We couldn&apos;t load accounts right now. Refresh to try again.
        </p>
      </main>
    );
  }

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            Admin · Users
          </p>
          <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
            Accounts <span className="text-champagne">&amp; access.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-[1.75] text-bone/55">
            Promote verified accounts, lift or apply bans, and delete accounts.
            Saved-brief answers are never shown here. The last active admin
            cannot be banned, demoted, or deleted.
          </p>
        </div>
        <Link href="/admin/fragrances" className={adminSecondaryButtonClass}>
          Browse catalog
        </Link>
      </header>

      <section className={`mt-8 ${adminPanelClass}`}>
        <form
          action="/admin/users"
          method="get"
          className="flex flex-col gap-3 sm:flex-row sm:items-end"
        >
          <div className="min-w-0 flex-1">
            <label
              htmlFor="user-search"
              className="block text-[10px] uppercase tracking-[0.22em] text-bone/55"
            >
              Search accounts
            </label>
            <input
              id="user-search"
              name="q"
              type="search"
              defaultValue={q}
              maxLength={120}
              placeholder="Email or name"
              className={`mt-2 ${adminInputClass}`}
            />
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={adminPrimaryButtonClass}>
              Search
            </button>
            {q ? (
              <Link href="/admin/users" className={adminTextButtonClass}>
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
              ? `No accounts match “${q}”.`
              : "No accounts have been created yet."}
          </p>
        ) : (
          <AdminUsersTable items={data.items} currentAdminId={access.admin.id} />
        )}
        <Pagination
          q={q}
          page={data.page}
          pageCount={data.pageCount}
          total={data.total}
        />
      </section>
    </main>
  );
}

export default function AdminUsersPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Loading admin users" />}>
      <UsersBody searchParams={searchParams} />
    </Suspense>
  );
}
