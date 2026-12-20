import type { Metadata } from "next";
import { AdminNav } from "@/components/admin-nav";

export const metadata: Metadata = {
  title: {
    default: "Admin — Scent Match",
    template: "%s — Admin — Scent Match",
  },
  robots: { index: false, follow: false },
};

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <div className="border-b border-white/[0.06] bg-white/[0.015]">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-4 px-6 py-5 md:flex-row md:items-center md:justify-between md:px-10">
          <div className="min-w-0">
            <p className="text-[10px] font-semibold uppercase tracking-[0.3em] text-bone/80">
              Scent Match <span className="text-champagne">Admin</span>
            </p>
            <p className="mt-1.5 text-[11px] leading-relaxed text-bone/45">
              Changes are audited and go live when saved.
            </p>
          </div>
          <AdminNav />
        </div>
      </div>
      {children}
    </>
  );
}
