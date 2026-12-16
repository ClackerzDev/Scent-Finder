/**
 * Request-origin and client-key helpers for the public recommendation route.
 *
 * Pure and header-only so the policy can be unit-tested without a server.
 *
 * `X-Forwarded-Host` is deliberately not trusted here: a client can send it, so
 * accepting it would let a cross-site caller satisfy the same-origin check. If a
 * host terminates TLS in front of Next.js and rewrites `Host`, configure the
 * proxy to preserve the public host instead of opting this route into a
 * spoofable header. Verify that behavior in staging before launch.
 */

export function isSameOrigin(
  origin: string | null,
  host: string | null
): boolean {
  // Non-browser clients such as curl omit Origin. The route is anonymous and
  // read-only, and the rate limiter still applies to them.
  if (origin === null) return true;
  if (!host) return false;

  try {
    return new URL(origin).host.toLowerCase() === host.trim().toLowerCase();
  } catch {
    return false;
  }
}

/**
 * Best-effort client identity for the per-process rate limiter.
 *
 * Any forwarded header can be spoofed unless the edge proxy overwrites it, so
 * this is an abuse guard, not an authorization signal. A shared limiter keyed
 * by a trusted edge identity is still required before public traffic.
 */
export function clientKey(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  const forwarded = headers.get("x-forwarded-for");
  const forwardedIp = forwarded?.split(",")[0]?.trim();
  const candidate = realIp || forwardedIp || "unknown";
  return candidate.length > 128 ? "unknown" : candidate;
}
