import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: [
      {
        // Unit tests run outside Next's React Server Component condition, so the
        // real package would throw on import.
        find: "server-only",
        replacement: fileURLToPath(
          new URL("./test/stubs/server-only.ts", import.meta.url)
        ),
      },
      {
        find: /^@\//,
        replacement: `${fileURLToPath(new URL(".", import.meta.url))}/`,
      },
    ],
  },
  test: {
    environment: "node",
    include: ["**/*.test.ts"],
  },
});
