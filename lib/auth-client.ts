"use client";

import { createAuthClient } from "better-auth/react";

/**
 * Browser auth client. Uses the current origin's `/api/auth/*` endpoints; the
 * server instance and database adapter stay in `lib/auth.ts` (server-only).
 *
 * The default redirect plugin is disabled so navigation after sign-in and
 * password reset stays under our control (`safeNextPath`) instead of a full
 * page redirect driven by a server-provided URL.
 */
export const authClient = createAuthClient({
  disableDefaultFetchPlugins: true,
});
