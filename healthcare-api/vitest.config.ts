import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    projects: [
      { test: { name: "unit", include: ["tests/unit/**/*.test.ts"] } },
      {
        test: {
          name: "integration",
          include: ["tests/integration/**/*.test.ts"],
          globalSetup: ["tests/integration/support/global-setup.ts"],
          // Each file opens up to 10 database connections, and MySQL allows 151 together with the running apps.
          maxWorkers: 8,
          testTimeout: 20_000,
          hookTimeout: 20_000,
        },
      },
    ],
  },
});
