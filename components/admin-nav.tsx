"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const items = [
  { href: "/admin", label: "Overview", exact: true },
  { href: "/admin/users", label: "Users", exact: false },
  { href: "/admin/fragrances", label: "Fragrances", exact: false },
  { href: "/admin/submissions", label: "Submissions", exact: false },
  { href: "/admin/fragrances/new", label: "New fragrance", exact: true },
] as const;

export function AdminNav() {
  const pathname = usePathname();

  return (
    <nav
      aria-label="Admin sections"
      className="-mx-1 flex max-w-full items-center gap-1 overflow-x-auto px-1 pb-1"
    >
      {items.map((item) => {
        const active = item.exact
          ? pathname === item.href
          : pathname === item.href || pathname?.startsWith(`${item.href}/`);
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? "page" : undefined}
            className={`shrink-0 rounded-full px-3.5 py-2 text-[10px] uppercase tracking-[0.18em] transition focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne ${
              active
                ? "bg-champagne text-ink"
                : "border border-white/10 text-bone/60 hover:border-bone/30 hover:text-bone"
            }`}
          >
            {item.label}
          </Link>
        );
      })}
    </nav>
  );
}
