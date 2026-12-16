/**
 * Sanitize a `next` query parameter before using it as an in-app redirect.
 *
 * Only same-origin relative paths are allowed. Anything that resolves to a
 * different origin (protocol-relative URLs, backslash tricks, absolute URLs,
 * or malformed encodings) is discarded so the account flow cannot be turned
 * into an open redirect.
 */
export function safeNextPath(raw: string | null | undefined): string | null {
  if (typeof raw !== "string") return null;
  if (/[\u0000-\u001f\u007f]/.test(raw)) return null;

  const value = raw.trim();
  if (!value.startsWith("/") || value.startsWith("//")) return null;

  try {
    const base = "https://scent-match.invalid";
    const url = new URL(value, base);
    if (url.origin !== base) return null;
    // Keep the exact relative form; it is already same-origin.
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return null;
  }
}
