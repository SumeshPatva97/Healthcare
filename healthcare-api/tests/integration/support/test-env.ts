import { existsSync } from "node:fs";

/** The same accounts as development, but always the separate test database. */
export function testDatabaseUrls() {
  if (existsSync(".env") && !process.env.MIGRATION_DATABASE_URL) process.loadEnvFile(".env");
  const forTests = (value: string | undefined) => {
    const url = new URL(value ?? "");
    url.pathname = "/healtheasy_test";
    return url.href;
  };
  return { app: forTests(process.env.DATABASE_URL), migrator: forTests(process.env.MIGRATION_DATABASE_URL) };
}
