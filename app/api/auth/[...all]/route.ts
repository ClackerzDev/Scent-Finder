import { getAuth } from "@/lib/auth";

/**
 * Better Auth handler. CSRF, origin checks, rate limiting, password hashing, and
 * session cookies are owned by Better Auth; this file only forwards requests.
 */

async function handle(request: Request): Promise<Response> {
  const auth = await getAuth();
  return auth.handler(request);
}

export function GET(request: Request): Promise<Response> {
  return handle(request);
}

export function POST(request: Request): Promise<Response> {
  return handle(request);
}

export function PATCH(request: Request): Promise<Response> {
  return handle(request);
}

export function PUT(request: Request): Promise<Response> {
  return handle(request);
}

export function DELETE(request: Request): Promise<Response> {
  return handle(request);
}
