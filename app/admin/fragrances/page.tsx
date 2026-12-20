import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { formatAdminTimestamp } from "@/lib/admin/format";
import {
  type AdminSearchParams,
  buildAdminPageHref,
  parseAdminListQuery,
} from "@/lib/admin/query";
import { ADMIN_CATALOG_SOURCES } from "@/lib/admin/schema";
import {
  adminInputClass,
  adminPanelClass,
  adminPillClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { listAdminFragrances } from "@/lib/admin/fragrances-dal";
import { formatPrice } from "@/lib/config";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "Fragrances" };

type SearchParams = Promise<AdminSearchParams>;

const STATUS_FILTERS = ["published", "draft", "archived"] as const;

function statusTone(status: string) {
  if (status === "published") return "success" as const;
  if (status === "draft") return "warning" as const;
  return "neutral" as const;
}

async function FragrancesBody({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  const access = await getAdminPageAccess();
  if (access.status !== "ok") {
    return (
      <AdminGateBoundary status={access.status} nextPath="/admin/fragrances" />
    );
  }

  const params = await searchParams;
  const query = parseAdminListQuery(params, {
    statuses: STATUS_FILTERS,
    sources: ADMIN_CATALOG_SOURCES,
  });

  let data;
  try {
    const db = await getDb();
    data = await listAdminFragrances(db, {
      q: query.q,
      status: query.status,
      source: query.source,
      page: query.page,
    });
  } catch (error) {
    console.error(
      "[admin] failed to load fragrances:",
      error instanceof Error ? error.message : "unknown error"
    );
    return (
      <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
        <p role="alert" className={adminPanelClass}>
          We couldn&apos;t load the catalog right now. Refresh to try again.
        </p>
      </main>
    );
  }

  const filterQuery = {
    q: query.q,
    status: query.status,
    source: query.source,
  };
  const hasFilters = Boolean(query.q || query.status || query.source);

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            Admin · Catalog
          </p>
          <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
            Fragrance <span className="text-champagne">catalog.</span>
          </h1>
          <p className="mt-4 max-w-2xl text-sm leading-[1.75] text-bone/55">
            Search and filter every fragrance. Admin-created or edited entries
            are protected from `db:seed` overwrites.
          </p>
        </div>
        <Link
          href="/admin/fragrances/new"
          className={adminPrimaryButtonClass}
        >
          New fragrance
        </Link>
      </header>

      <section className={`mt-8 ${adminPanelClass}`}>
        <form
          action="/admin/fragrances"
          method="get"
          className="grid gap-3 md:grid-cols-[1.6fr_1fr_1fr_auto] md:items-end"
        >
          <div className="min-w-0">
            <label
              htmlFor="catalog-search"
              className="block text-[10px] uppercase tracking-[0.22em] text-bone/55"
            >
              Search catalog
            </label>
            <input
              id="catalog-search"
              name="q"
              type="search"
              defaultValue={query.q}
              maxLength={120}
              placeholder="Name, brand, or slug"
              className={`mt-2 ${adminInputClass}`}
            />
          </div>
          <div>
            <label
              htmlFor="catalog-status"
              className="block text-[10px] uppercase tracking-[0.22em] text-bone/55"
            >
              Status
            </label>
            <select
              id="catalog-status"
              name="status"
              defaultValue={query.status}
              className={`mt-2 ${adminInputClass}`}
            >
              <option value="">All statuses</option>
              <option value="published">Published</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>
          <div>
            <label
              htmlFor="catalog-source"
              className="block text-[10px] uppercase tracking-[0.22em] text-bone/55"
            >
              Source
            </label>
            <select
              id="catalog-source"
              name="source"
              defaultValue={query.source}
              className={`mt-2 ${adminInputClass}`}
            >
              <option value="">All sources</option>
              <option value="seed">Seed</option>
              <option value="admin">Admin</option>
            </select>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="submit" className={adminPrimaryButtonClass}>
              Apply
            </button>
            {hasFilters ? (
              <Link href="/admin/fragrances" className={adminTextButtonClass}>
                Clear
              </Link>
            ) : null}
          </div>
        </form>
        <p className="mt-3 text-[11px] text-bone/45">
          Signed in as {access.admin.email}
        </p>
      </section>

      <section className={`mt-6 ${adminPanelClass}`}>
        {data.items.length === 0 ? (
          <p className="text-sm leading-relaxed text-bone/55">
            {hasFilters
              ? "No fragrances match those filters."
              : "No fragrances in the catalog yet."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-[12px]">
              <thead>
                <tr className="border-b border-white/10 text-[9px] uppercase tracking-[0.18em] text-bone/40">
                  <th className="pb-3 pr-4 font-medium">Fragrance</th>
                  <th className="pb-3 pr-4 font-medium">Status</th>
                  <th className="pb-3 pr-4 font-medium">Source</th>
                  <th className="pb-3 pr-4 font-medium">Audience</th>
                  <th className="pb-3 pr-4 font-medium">Price</th>
                  <th className="pb-3 pr-4 font-medium">Updated</th>
                  <th className="pb-3 font-medium">Edit</th>
                </tr>
              </thead>
              <tbody>
                {data.items.map((item) => (
                  <tr
                    key={item.id}
                    className="border-b border-white/[0.06] align-top last:border-0"
                  >
                    <td className="py-3.5 pr-4">
                      <p className="text-bone/85">{item.name}</p>
                      <p className="mt-0.5 text-[11px] text-bone/45">
                        {item.brandName} · {item.slug}
                      </p>
                    </td>
                    <td className="py-3.5 pr-4">
                      <span className={adminPillClass(statusTone(item.status))}>
                        {item.status}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4">
                      <span
                        className={adminPillClass(
                          item.catalogSource === "admin"
                            ? "accent"
                            : "neutral"
                        )}
                      >
                        {item.catalogSource}
                      </span>
                    </td>
                    <td className="py-3.5 pr-4 text-bone/60">
                      {item.audience}
                    </td>
                    <td className="whitespace-nowrap py-3.5 pr-4 text-bone/60">
                      {formatPrice(item.pricePhp)}
                    </td>
                    <td className="whitespace-nowrap py-3.5 pr-4 text-[11px] text-bone/50">
                      {formatAdminTimestamp(item.updatedAt)}
                    </td>
                    <td className="py-3.5">
                      <Link
                        href={`/admin/fragrances/${item.id}`}
                        className={adminTextButtonClass}
                      >
                        Edit
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-[11px] text-bone/45">
            {data.total} {data.total === 1 ? "fragrance" : "fragrances"} · Page{" "}
            {data.page} of {data.pageCount}
          </p>
          {data.pageCount > 1 ? (
            <div className="flex items-center gap-2">
              {data.page > 1 ? (
                <Link
                  href={buildAdminPageHref(
                    "/admin/fragrances",
                    filterQuery,
                    data.page - 1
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
              {data.page < data.pageCount ? (
                <Link
                  href={buildAdminPageHref(
                    "/admin/fragrances",
                    filterQuery,
                    data.page + 1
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
          ) : null}
        </div>
      </section>
    </main>
  );
}

export default function AdminFragrancesPage({
  searchParams,
}: {
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Loading admin catalog" />}>
      <FragrancesBody searchParams={searchParams} />
    </Suspense>
  );
}
