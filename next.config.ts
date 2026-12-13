import type { NextConfig } from "next";

const isProduction = process.env.NODE_ENV === "production";

/**
 * Baseline response headers.
 *
 * A nonce-based Content-Security-Policy is intentionally deferred to Phase 5:
 * it needs a per-request nonce, which means `proxy.ts` rather than static
 * config. HSTS omits `preload` until the production domain is final, because
 * preload is a long-lived commitment.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  {
    key: "Permissions-Policy",
    value: "camera=(), microphone=(), geolocation=(), payment=()",
  },
  ...(isProduction
    ? [
        {
          key: "Strict-Transport-Security",
          value: "max-age=31536000; includeSubDomains",
        },
      ]
    : []),
];

const nextConfig: NextConfig = {
  poweredByHeader: false,
  // PGlite ships WASM/worker assets and postgres-js opens sockets: keep both out
  // of the Server Components bundle and load them as native Node packages.
  serverExternalPackages: ["@electric-sql/pglite", "postgres"],
  experimental: {
    agentFeedback: true,
  },
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  /**
   * `/quiz` and `/match` were two separate recommenders. They are now one flow,
   * so the old quiz URLs keep working for bookmarks and external links.
   */
  async redirects() {
    return [
      {
        source: "/quiz",
        destination: "/match",
        permanent: false,
      },
      {
        source: "/quiz/:path*",
        destination: "/match",
        permanent: false,
      },
    ];
  },
  async headers() {
    return [
      {
        source: "/:path*",
        headers: securityHeaders,
      },
    ];
  },
};

export default nextConfig;
