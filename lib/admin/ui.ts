/**
 * Shared visual classes for the admin dashboard. Pure strings (no server-only
 * imports) so both client forms and server pages can use the same styling as
 * the account area: dark ink, bone text, champagne accents.
 */

export const adminInputClass =
  "h-11 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 text-sm text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20 disabled:cursor-not-allowed disabled:opacity-45";

export const adminTextareaClass =
  "min-h-32 w-full rounded-xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm leading-relaxed text-bone placeholder:text-bone/35 transition focus:border-champagne/50 focus:bg-white/[0.05] focus:outline-none focus-visible:ring-2 focus-visible:ring-champagne/20";

export const adminLabelClass =
  "block text-[10px] uppercase tracking-[0.22em] text-bone/55";

export const adminHintClass = "mt-1.5 text-[11px] leading-relaxed text-bone/40";

export const adminErrorTextClass = "mt-1.5 text-[11px] leading-relaxed text-red-300";

export const adminPanelClass =
  "rounded-2xl border border-white/10 bg-white/[0.02] p-5 md:p-6";

export const adminPrimaryButtonClass =
  "inline-flex h-10 items-center justify-center rounded-full bg-champagne px-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-ink transition hover:bg-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";

export const adminSecondaryButtonClass =
  "inline-flex h-10 items-center justify-center rounded-full border border-white/15 px-5 text-[10px] uppercase tracking-[0.18em] text-bone/70 transition hover:border-bone/40 hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";

export const adminTextButtonClass =
  "inline-flex items-center text-[10px] uppercase tracking-[0.18em] text-bone/50 transition hover:text-bone focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-champagne disabled:cursor-not-allowed disabled:opacity-40";

export const adminDangerButtonClass =
  "inline-flex h-10 items-center justify-center rounded-full border border-red-300/40 bg-red-400/15 px-5 text-[10px] font-semibold uppercase tracking-[0.18em] text-red-100 transition hover:bg-red-400/25 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-200 disabled:cursor-not-allowed disabled:opacity-40";

export const adminPillBaseClass =
  "inline-flex h-6 items-center rounded-full border px-2.5 text-[9px] uppercase tracking-[0.16em]";

export type AdminPillTone =
  | "neutral"
  | "accent"
  | "success"
  | "warning"
  | "danger";

export function adminPillClass(tone: AdminPillTone): string {
  switch (tone) {
    case "accent":
      return `${adminPillBaseClass} border-champagne/30 bg-champagne/10 text-champagne`;
    case "success":
      return `${adminPillBaseClass} border-emerald-300/25 bg-emerald-300/10 text-emerald-100/85`;
    case "warning":
      return `${adminPillBaseClass} border-amber-300/25 bg-amber-300/10 text-amber-100/85`;
    case "danger":
      return `${adminPillBaseClass} border-red-300/30 bg-red-400/10 text-red-200`;
    default:
      return `${adminPillBaseClass} border-white/10 bg-white/[0.03] text-bone/60`;
  }
}
