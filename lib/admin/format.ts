/**
 * Pure display helpers for admin pages. Times render in UTC so server and
 * client output match regardless of the viewer's timezone.
 */

const DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "UTC",
});

export function formatAdminTimestamp(iso: string | null): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  try {
    return `${DATE_TIME_FORMATTER.format(date)} UTC`;
  } catch {
    return iso;
  }
}
