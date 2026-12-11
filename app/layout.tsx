import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Scent Match | Fragrance Discovery Engine",
    template: "%s | Scent Match",
  },
  description:
    "Find perfumes that match your taste by notes, occasions, and performance — without blind-buying.",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 flex flex-col">
        {/* Shared Navigation Bar */}
        <nav className="w-full border-b border-zinc-800">
          <div className="flex items-center justify-between px-8 py-6 max-w-6xl mx-auto">
            <Link
              href="/"
              className="text-xl font-bold tracking-wider uppercase hover:text-amber-400 transition"
            >
              Scent Match
            </Link>
            <div className="space-x-6 text-sm text-zinc-400">
              <Link href="/#how-it-works" className="hover:text-white transition">
                How It Works
              </Link>
              <Link href="/finder" className="hover:text-white transition">
                Scent Finder
              </Link>
            </div>
          </div>
        </nav>

        {/* Active Page Content (app/page.tsx or app/finder/page.tsx) */}
        <div className="flex-1">{children}</div>

        {/* Shared Footer */}
        <footer className="px-8 py-10 text-center text-sm text-zinc-500 border-t border-zinc-800">
          Scent Match — fragrance discovery, without the blind buy.
        </footer>
      </body>
    </html>
  );
}
