import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { AdminFragranceForm } from "@/components/admin/fragrance-form";
import {
  getAdminCatalogOptions,
  getAdminFragrance,
} from "@/lib/admin/fragrances-dal";
import {
  type AdminSearchParams,
  firstSearchParam,
} from "@/lib/admin/query";
import {
  adminPanelClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "Edit fragrance" };

type Params = Promise<{ id: string }>;
type SearchParams = Promise<AdminSearchParams>;

function parseId(raw: string): number | null {
  if (!/^[1-9]\d*$/.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) && id <= 2_147_483_647 ? id : null;
}

async function EditFragranceBody({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  const access = await getAdminPageAccess();
  const { id: rawId } = await params;
  const nextPath = `/admin/fragrances/${encodeURIComponent(rawId)}`;

  if (access.status !== "ok") {
    return <AdminGateBoundary status={access.status} nextPath={nextPath} />;
  }

  const savedParam = firstSearchParam(await searchParams, "saved");
  const id = parseId(rawId);

  if (id === null) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
        <div className={adminPanelClass}>
          <h1 className="text-xl font-semibold text-bone">
            Fragrance not found
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-bone/55">
            That fragrance id is not valid. Pick an entry from the catalog list
            instead.
          </p>
          <Link
            href="/admin/fragrances"
            className={`${adminTextButtonClass} mt-4`}
          >
            Back to catalog
          </Link>
        </div>
      </main>
    );
  }

  let record;
  let options;
  try {
    const db = await getDb();
    record = await getAdminFragrance(db, id);
    if (record) options = await getAdminCatalogOptions(db);
  } catch (error) {
    console.error(
      "[admin] failed to load fragrance:",
      error instanceof Error ? error.message : "unknown error"
    );
    return (
      <main className="mx-auto w-full max-w-4xl px-6 py-12 md:px-10 md:py-16">
        <p role="alert" className={adminPanelClass}>
          We couldn&apos;t load that fragrance right now. Refresh to try again.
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

  if (!record || !options) {
    return (
      <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
        <div className={adminPanelClass}>
          <h1 className="text-xl font-semibold text-bone">
            Fragrance not found
          </h1>
          <p className="mt-2 text-sm leading-relaxed text-bone/55">
            That fragrance may have been removed, or its id doesn&apos;t exist.
          </p>
          <Link
            href="/admin/fragrances"
            className={`${adminTextButtonClass} mt-4`}
          >
            Back to catalog
          </Link>
        </div>
      </main>
    );
  }

  const today = new Date().toISOString().slice(0, 10);

  return (
    <main className="mx-auto w-full max-w-4xl px-6 py-12 md:px-10 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div className="min-w-0">
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            Admin · Catalog
          </p>
          <h1 className="mt-5 break-words text-[clamp(2.2rem,5.4vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
            Edit <span className="text-champagne">{record.name}.</span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-[1.75] text-bone/55">
            {record.brandName} · <span className="text-bone/70">{record.slug}</span>{" "}
            · Source: {record.catalogSource}. Saving marks this row admin-owned
            so `db:seed` leaves it alone.
          </p>
        </div>
        <Link href="/admin/fragrances" className={adminSecondaryButtonClass}>
          Back to catalog
        </Link>
      </header>

      {savedParam === "created" ? (
        <p
          role="status"
          className="mt-6 rounded-xl border border-champagne/25 bg-champagne/[0.06] px-4 py-3 text-[11px] leading-relaxed text-bone/75"
        >
          Fragrance created. You can keep editing below.
        </p>
      ) : null}

      <div className="mt-8">
        <AdminFragranceForm
          key={record.id}
          mode="edit"
          options={options}
          record={record}
          today={today}
        />
      </div>
    </main>
  );
}

export default function AdminEditFragrancePage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: SearchParams;
}) {
  return (
    <Suspense fallback={<AdminLoading label="Loading fragrance" />}>
      <EditFragranceBody params={params} searchParams={searchParams} />
    </Suspense>
  );
}
