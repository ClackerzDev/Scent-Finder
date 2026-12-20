import type { ReactNode } from "react";
import Link from "next/link";
import { headers } from "next/headers";
import { connection } from "next/server";
import { resolveAdminAccess } from "@/lib/admin/auth";
import type { AdminIdentity } from "@/lib/admin/types";
import { adminPrimaryButtonClass, adminSecondaryButtonClass } from "@/lib/admin/ui";

/**
 * Server-side admin page gate.
 *
 * `connection()` forces request-time rendering so static prerendering never
 * evaluates a session. Every admin page calls this inside its own Suspense
 * boundary; authorization is re-read from the database on every request and
 * the result is never cached. The role shown in the account UI is only a link
 * hint and is never used here.
 */

export type AdminGateState =
  | { status: "ok"; admin: AdminIdentity }
  | { status: "unauthenticated" }
  | { status: "forbidden" }
  | { status: "unavailable" };

export async function getAdminPageAccess(): Promise<AdminGateState> {
  await connection();
  try {
    const requestHeaders = await headers();
    const access = await resolveAdminAccess(requestHeaders);
    if (access.status === "ok") {
      return { status: "ok", admin: access.admin };
    }
    return { status: access.status };
  } catch (error) {
    console.error(
      "[admin] failed to resolve page access:",
      error instanceof Error ? error.message : "unknown error"
    );
    return { status: "unavailable" };
  }
}

export function AdminLoading({ label = "Loading admin" }: { label?: string }) {
  return (
    <main
      className="mx-auto w-full max-w-6xl px-6 py-12 md:px-10 md:py-16"
      aria-busy="true"
      aria-label={label}
    >
      <div className="h-3 w-24 rounded bg-white/10" />
      <div className="mt-6 h-11 w-2/3 max-w-md rounded bg-white/10" />
      <div className="mt-8 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {[0, 1, 2, 3].map((index) => (
          <div
            key={index}
            className="h-24 rounded-2xl border border-white/10 bg-white/[0.02]"
          />
        ))}
      </div>
      <div className="mt-6 h-56 rounded-2xl border border-white/10 bg-white/[0.02]" />
    </main>
  );
}

export function AdminGateBoundary({
  status,
  nextPath,
  children,
}: {
  status: Exclude<AdminGateState["status"], "ok">;
  nextPath: string;
  children?: ReactNode;
}) {
  const signInHref = `/account?next=${encodeURIComponent(nextPath)}`;

  return (
    <main className="mx-auto w-full max-w-3xl px-6 py-12 md:px-10 md:py-16">
      <p className="flex items-center gap-4 text-[10px] uppercase tracking-[0.4em] text-bone/55">
        <span aria-hidden className="h-px w-10 bg-bone/30" />
        Scent Match · Admin
      </p>

      {status === "unauthenticated" ? (
        <>
          <h1 className="mt-6 text-[clamp(2.2rem,5.6vw,3.6rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.045em]">
            Admin sign-in
            <span className="block text-champagne">required.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
            Sign in with an admin account to manage users and the fragrance
            catalog. Admin access is verified against the database on every
            request.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link href={signInHref} className={adminPrimaryButtonClass}>
              Sign in
            </Link>
            <Link href="/" className={adminSecondaryButtonClass}>
              Back to Scent Match
            </Link>
          </div>
        </>
      ) : null}

      {status === "forbidden" ? (
        <>
          <h1 className="mt-6 text-[clamp(2.2rem,5.6vw,3.6rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.045em]">
            Admin access
            <span className="block text-champagne">required.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
            This account doesn&apos;t have verified admin access. If you were
            recently promoted, make sure your email is verified, then sign out
            and sign in again.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link href="/account" className={adminPrimaryButtonClass}>
              Open your account
            </Link>
            <Link href="/" className={adminSecondaryButtonClass}>
              Back to Scent Match
            </Link>
          </div>
        </>
      ) : null}

      {status === "unavailable" ? (
        <>
          <h1 className="mt-6 text-[clamp(2.2rem,5.6vw,3.6rem)] font-extrabold uppercase leading-[0.92] tracking-[-0.045em]">
            Admin is
            <span className="block text-champagne">unavailable.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-[1.75] text-bone/55">
            We couldn&apos;t verify admin access right now. Wait a moment and
            try again.
          </p>
          <div className="mt-7 flex flex-wrap items-center gap-3">
            <Link href={nextPath} className={adminPrimaryButtonClass}>
              Try again
            </Link>
            <Link href="/" className={adminSecondaryButtonClass}>
              Back to Scent Match
            </Link>
          </div>
        </>
      ) : null}

      {children}
    </main>
  );
}
