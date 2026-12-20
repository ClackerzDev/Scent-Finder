"use client";

import { Suspense } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";

const linkBase =
  "whitespace-nowrap text-[9px] uppercase tracking-[0.16em] transition sm:tracking-[0.2em] md:text-[10px] md:tracking-[0.24em]";
const activeClass = "border-b border-champagne/60 pb-1 text-bone";
const idleClass = "text-bone/55 hover:text-bone";

function isActive(pathname: string | null, href: string): boolean {
  if (!pathname) return false;
  if (href === "/") return pathname === "/";
  return pathname === href || pathname.startsWith(`${href}/`);
}

function SiteNavBar({ pathname }: { pathname: string | null }) {
  const finderActive =
    isActive(pathname, "/finder") ||
    (pathname !== null && pathname.startsWith("/scent/"));
  const matchActive = isActive(pathname, "/match");
  const accountActive =
    isActive(pathname, "/account") || isActive(pathname, "/admin");

  return (
    <nav className="relative z-50 border-b border-white/[0.06]">
      <div className="mx-auto flex h-20 w-full max-w-[1440px] items-center justify-between px-6 md:px-10">
        <Link
          href="/"
          className="text-[11px] font-semibold uppercase tracking-[0.28em] text-bone/90 transition hover:text-bone md:text-[12px] md:tracking-[0.34em]"
        >
          Scent Match<span className="text-champagne">.</span>
        </Link>
        <div className="flex items-center gap-4 sm:gap-6 md:gap-9">
          <Link
            href="/#how-it-works"
            className="hidden whitespace-nowrap text-[9px] uppercase tracking-[0.2em] text-bone/55 transition hover:text-bone sm:inline md:text-[10px] md:tracking-[0.24em]"
          >
            How it works
          </Link>
          <Link
            href="/finder"
            aria-current={finderActive ? "page" : undefined}
            className={`${linkBase} ${finderActive ? activeClass : idleClass}`}
          >
            Finder
          </Link>
          <Link
            href="/match"
            aria-current={matchActive ? "page" : undefined}
            className={`${linkBase} ${matchActive ? activeClass : idleClass}`}
          >
            Match
          </Link>
          <Link
            href="/account"
            aria-current={accountActive ? "page" : undefined}
            className={`${linkBase} ${accountActive ? activeClass : idleClass}`}
          >
            Account
          </Link>
        </div>
      </div>
    </nav>
  );
}

function SiteNavWithPath() {
  const pathname = usePathname();
  return <SiteNavBar pathname={pathname} />;
}

/**
 * `usePathname()` is request/URL data under Cache Components, so the active
 * nav links stream inside a Suspense boundary; the static fallback ships in the
 * prerendered shell and updates after hydration.
 */
export function SiteNav() {
  return (
    <Suspense fallback={<SiteNavBar pathname={null} />}>
      <SiteNavWithPath />
    </Suspense>
  );
}
