import { execFileSync } from "node:child_process";
import mariadb from "mariadb";
import { testDatabaseUrls } from "./test-env.js";

/** Rebuilds the test database from the migrations, so the migrations themselves are tested on an empty database. */
export default async function setup() {
  const { app, migrator } = testDatabaseUrls();
  const url = new URL(migrator);
  const connection = await mariadb.createConnection({
    host: url.hostname,
    port: Number(url.port),
    user: decodeURIComponent(url.username),
    password: decodeURIComponent(url.password),
    database: "healtheasy_test",
    allowPublicKeyRetrieval: true,
  });
  // Two test runs at once would delete each other's tables, so the second waits.
  const [lock] = await connection.query("SELECT GET_LOCK('healtheasy_test', 100) AS acquired");
  if (Number(lock.acquired) !== 1) throw new Error("Another integration test run is still using the test database");

  const tables: { name: string }[] = await connection.query("SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = 'healtheasy_test'");
  await connection.query("SET FOREIGN_KEY_CHECKS = 0");
  for (const { name } of tables) await connection.query(`DROP TABLE \`healtheasy_test\`.\`${name}\``);

  const env = { ...process.env, DATABASE_URL: app, MIGRATION_DATABASE_URL: migrator };
  const run = (...args: string[]) => execFileSync(process.execPath, args, { env, stdio: ["ignore", "ignore", "inherit"] });
  run("node_modules/prisma/build/index.js", "migrate", "deploy");
  run("node_modules/tsx/dist/cli.mjs", "scripts/apply-grants.ts");
  return () => connection.end();
}
