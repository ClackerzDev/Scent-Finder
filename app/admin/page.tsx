import { Suspense } from "react";
import Link from "next/link";
import {
  AdminGateBoundary,
  AdminLoading,
  getAdminPageAccess,
} from "@/components/admin/admin-access";
import { getAdminOverview } from "@/lib/admin/users-dal";
import { formatAdminTimestamp } from "@/lib/admin/format";
import {
  adminPanelClass,
  adminPillClass,
  adminPrimaryButtonClass,
  adminSecondaryButtonClass,
  adminTextButtonClass,
} from "@/lib/admin/ui";
import { getDb } from "@/lib/db/client";

export const metadata = { title: "Overview" };

async function OverviewBody() {
  const access = await getAdminPageAccess();
  if (access.status !== "ok") {
    return <AdminGateBoundary status={access.status} nextPath="/admin" />;
  }

  let overview;
  try {
    const db = await getDb();
    overview = await getAdminOverview(db);
  } catch (error) {
    console.error(
      "[admin] failed to load overview:",
      error instanceof Error ? error.message : "unknown error"
    );
    return (
      <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
        <p role="alert" className={adminPanelClass}>
          We couldn&apos;t load the admin overview right now. Refresh to try
          again.
        </p>
      </main>
    );
  }

  const stats = [
    { label: "Accounts", value: overview.counts.users },
    { label: "Verified emails", value: overview.counts.verifiedUsers },
    { label: "Admins", value: overview.counts.admins },
    { label: "Banned", value: overview.counts.bannedUsers },
    { label: "Saved briefs", value: overview.counts.usersWithBrief },
    { label: "Fragrances", value: overview.counts.fragrances },
    { label: "Published", value: overview.counts.publishedFragrances },
    { label: "Admin-owned", value: overview.counts.adminFragrances },
    { label: "Pending suggestions", value: overview.counts.pendingSubmissions },
  ];

  return (
    <main className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16">
      <header className="flex flex-wrap items-end justify-between gap-5">
        <div>
          <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
            <span aria-hidden className="h-px w-10 bg-bone/30" />
            Admin · Overview
          </p>
          <h1 className="mt-5 text-[clamp(2.2rem,5.4vw,3.6rem)] font-extrabold uppercase leading-[0.9] tracking-[-0.045em]">
            Catalog <span className="text-champagne">control.</span>
          </h1>
          <p className="mt-4 max-w-xl text-sm leading-[1.75] text-bone/55">
            Account counts, catalog status, and the latest moderation actions.
            Signed in as{" "}
            <span className="text-bone/80">{access.admin.email}</span>.
          </p>
        </div>
        <div className="flex flex-wrap gap-3">
          <Link href="/admin/users" className={adminSecondaryButtonClass}>
            Manage users
          </Link>
          <Link href="/admin/submissions" className={adminSecondaryButtonClass}>
            Review submissions
          </Link>
          <Link
            href="/admin/fragrances/new"
            className={adminPrimaryButtonClass}
          >
            New fragrance
          </Link>
        </div>
      </header>

      <section aria-label="Catalog and account counts" className="mt-8">
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          {stats.map((stat) => (
            <div key={stat.label} className={adminPanelClass}>
              <p className="text-[10px] uppercase tracking-[0.2em] text-bone/45">
                {stat.label}
              </p>
              <p className="mt-2 text-2xl font-bold tabular-nums text-bone">
                {stat.value}
              </p>
            </div>
          ))}
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-bone/45">
          Drafts: {overview.counts.draftFragrances} · Archived:{" "}
          {overview.counts.archivedFragrances} · Pending submissions:{" "}
          <Link
            href="/admin/submissions"
            className="text-champagne underline underline-offset-4 hover:text-bone"
          >
            {overview.counts.pendingSubmissions}
          </Link>
        </p>
      </section>

      <div className="mt-8 grid gap-6 lg:grid-cols-[1.35fr_1fr]">
        <section aria-labelledby="recent-users-heading" className={adminPanelClass}>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2
              id="recent-users-heading"
              className="text-[10px] uppercase tracking-[0.26em] text-bone/55"
            >
              Newest accounts
            </h2>
            <Link href="/admin/users" className={adminTextButtonClass}>
              View all users
            </Link>
          </div>

          {overview.recentUsers.length === 0 ? (
            <p className="mt-4 text-sm text-bone/55">No accounts yet.</p>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[520px] text-left text-[12px]">
                <thead>
                  <tr className="border-b border-white/10 text-[9px] uppercase tracking-[0.18em] text-bone/40">
                    <th className="pb-2 font-medium">Account</th>
                    <th className="pb-2 font-medium">Role</th>
                    <th className="pb-2 font-medium">Status</th>
                    <th className="pb-2 font-medium">Joined</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.recentUsers.map((user) => (
                    <tr
                      key={user.id}
                      className="border-b border-white/[0.06] last:border-0"
                    >
                      <td className="py-3 pr-4">
                        <p className="break-all text-bone/85">{user.email}</p>
                        <p className="mt-0.5 text-[11px] text-bone/45">
                          {user.name}
                        </p>
                      </td>
                      <td className="py-3 pr-4">
                        <span
                          className={adminPillClass(
                            user.role === "admin" ? "accent" : "neutral"
                          )}
                        >
                          {user.role}
                        </span>
                      </td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-1.5">
                          <span
                            className={adminPillClass(
                              user.emailVerified ? "success" : "warning"
                            )}
                          >
                            {user.emailVerified ? "Verified" : "Unverified"}
                          </span>
                          {user.banned ? (
                            <span className={adminPillClass("danger")}>
                              Banned
                            </span>
                          ) : null}
                        </div>
                      </td>
                      <td className="whitespace-nowrap py-3 text-[11px] text-bone/50">
                        {formatAdminTimestamp(user.createdAt)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <section aria-labelledby="recent-audit-heading" className={adminPanelClass}>
          <h2
            id="recent-audit-heading"
            className="text-[10px] uppercase tracking-[0.26em] text-bone/55"
          >
            Recent admin activity
          </h2>
          {overview.recentAudit.length === 0 ? (
            <p className="mt-4 text-sm text-bone/55">
              No admin actions have been recorded yet.
            </p>
          ) : (
            <ul className="mt-4 space-y-3">
              {overview.recentAudit.map((entry) => (
                <li
                  key={entry.id}
                  className="border-b border-white/[0.06] pb-3 last:border-0 last:pb-0"
                >
                  <p className="text-[12px] leading-relaxed text-bone/80">
                    {entry.summary}
                  </p>
                  <p className="mt-1 text-[10px] uppercase tracking-[0.14em] text-bone/40">
                    {entry.action} · {entry.actorEmail} ·{" "}
                    {formatAdminTimestamp(entry.createdAt)}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </main>
  );
}

export default function AdminOverviewPage() {
  return (
    <Suspense fallback={<AdminLoading label="Loading admin overview" />}>
      <OverviewBody />
    </Suspense>
  );
}
