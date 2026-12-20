import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { AdminFragranceForm } from "@/components/admin/fragrance-form";
import { getAdminCatalogOptions } from "@/lib/admin/fragrances-dal";
import {
  adminPanelClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "New fragrance" };

async function NewFragranceBody() {
  const access = await getAdminPageAccess();
  if (access.status !== "ok") {
    return (
      <AdminGateBoundary
        status={access.status}
        nextPath="/admin/fragrances/new"
      />
    );
  }

  let options;
  try {
    const db = await getDb();
    options = await getAdminCatalogOptions(db);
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

      <div className="mt-8">
        <AdminFragranceForm
          key="new"
          mode="create"
          options={options}
          record={null}
          today={today}
        />
      </div>
    </main>
  );
}

export default function AdminNewFragrancePage() {
  return (
    <Suspense fallback={<AdminLoading label="Loading fragrance form" />}>
      <NewFragranceBody />
    </Suspense>
  );
}
