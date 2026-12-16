import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import "./globals.css";

const archivo = localFont({
  src: "./fonts/Archivo-Variable.ttf",
  display: "swap",
  variable: "--font-archivo",
  weight: "100 900",
  style: "normal",
});

export const metadata: Metadata = {
  title: {
    default: "Scent Match — Find your signature scent",
    template: "%s | Scent Match",
  },
  description:
    "Tell us the notes you love and the ones you avoid. Scent Match ranks fragrances against your taste, occasion, and budget — and explains every match.",
};

export const viewport: Viewport = {
  themeColor: "#08080a",
  colorScheme: "dark",
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" className={archivo.variable} data-scroll-behavior="smooth">
      <body
        className={`${archivo.className} flex min-h-screen flex-col bg-ink text-bone`}
      >
        {/* Shared Navigation Bar */}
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
                className="whitespace-nowrap text-[9px] uppercase tracking-[0.16em] text-bone/55 transition hover:text-bone sm:tracking-[0.2em] md:text-[10px] md:tracking-[0.24em]"
              >
                Finder
              </Link>
              <Link
                href="/match"
                className="whitespace-nowrap border-b border-champagne/60 pb-1 text-[10px] uppercase tracking-[0.18em] text-bone transition hover:border-champagne sm:tracking-[0.24em]"
              >
                Match
              </Link>
              <Link
                href="/account"
                className="whitespace-nowrap text-[9px] uppercase tracking-[0.16em] text-bone/55 transition hover:text-bone sm:tracking-[0.2em] md:text-[10px] md:tracking-[0.24em]"
              >
                Account
              </Link>
            </div>
          </div>
        </nav>

        {/* Active Page Content */}
        <div className="flex-1">{children}</div>

        {/* Shared Footer */}
        <footer className="border-t border-white/[0.06] px-6 py-12 md:px-10">
          <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-8 md:flex-row md:items-start md:justify-between">
            <div>
              <p className="text-[11px] font-semibold uppercase tracking-[0.3em] text-bone/80">
                Scent Match<span className="text-champagne">.</span>
              </p>
              <p className="mt-3 max-w-xs text-xs leading-relaxed text-bone/55">
                Fragrance discovery, without the blind buy.
              </p>
            </div>
            <div className="flex flex-wrap gap-x-6 gap-y-3 text-[10px] uppercase tracking-[0.24em] text-bone/55">
              <Link href="/" className="transition hover:text-bone">
                Home
              </Link>
              <Link
                href="/#how-it-works"
                className="transition hover:text-bone"
              >
                How it works
              </Link>
              <Link href="/finder" className="transition hover:text-bone">
                Finder
              </Link>
              <Link href="/match" className="transition hover:text-bone">
                Match
              </Link>
              <Link href="/account" className="transition hover:text-bone">
                Account
              </Link>
            </div>
          </div>

          <div className="mx-auto mt-10 w-full max-w-[1440px] border-t border-white/[0.06] pt-6">
            <p className="max-w-4xl text-[10px] leading-relaxed text-bone/55">
              Fragrance note data may be incomplete. Allergies can be triggered
              by ingredients not listed here. Always check the manufacturer’s
              ingredient list and patch-test before wearing.
            </p>
            <p className="mt-4 text-[9px] uppercase tracking-[0.24em] text-bone/50">
              © 2026 Scent Match
            </p>
          </div>
        </footer>
      </body>
    </html>
  );
}
