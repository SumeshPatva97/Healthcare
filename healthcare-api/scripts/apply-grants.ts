// Gives the API's database account the smallest set of rights each table needs.
// Runs after every migration, so a new table is never left open or unusable by accident.
import { existsSync } from "node:fs";
import mariadb from "mariadb";

if (existsSync(".env") && !process.env.MIGRATION_DATABASE_URL) process.loadEnvFile(".env");

const FULL = "SELECT, INSERT, UPDATE, DELETE";
const LIMITED: Record<string, string | null> = {
  audit_logs: "SELECT, INSERT",
  consents: "SELECT, INSERT",
  organisation_reviews: "SELECT, INSERT",
  product_approvals: "SELECT, INSERT",
  recalls: "SELECT, INSERT",
  stock_movements: "SELECT, INSERT",
  page_versions: "SELECT, INSERT",
  order_status_history: "SELECT, INSERT",
  order_item_batches: "SELECT, INSERT",
  order_addresses: "SELECT, INSERT",
  order_notes: "SELECT, INSERT",
  invoices: "SELECT, INSERT",
  invoice_lines: "SELECT, INSERT",
  credit_notes: "SELECT, INSERT",
  credit_note_lines: "SELECT, INSERT",
  return_inspections: "SELECT, INSERT",
  lead_activities: "SELECT, INSERT",
  orders: "SELECT, INSERT, UPDATE",
  payments: "SELECT, INSERT, UPDATE",
  payment_events: "SELECT, INSERT, UPDATE",
  refunds: "SELECT, INSERT, UPDATE",
  bank_transfers: "SELECT, INSERT, UPDATE",
  invoice_series: "SELECT, INSERT, UPDATE",
  permissions: "SELECT",
  _prisma_migrations: null,
};

const migrator = new URL(process.env.MIGRATION_DATABASE_URL ?? "");
const app = decodeURIComponent(new URL(process.env.DATABASE_URL ?? "").username);
const schema = migrator.pathname.slice(1);
if (!/^\w+$/.test(app) || !/^\w+$/.test(schema)) throw new Error("Unexpected database or account name");

const connection = await mariadb.createConnection({
  host: migrator.hostname,
  port: Number(migrator.port || 3306),
  user: decodeURIComponent(migrator.username),
  password: decodeURIComponent(migrator.password),
  database: schema,
  ...(["127.0.0.1", "localhost"].includes(migrator.hostname) ? { allowPublicKeyRetrieval: true } : { ssl: true }),
});

try {
  const account = `'${app}'@'%'`;
  const rows: { name: string }[] = await connection.query(
    "SELECT TABLE_NAME AS name FROM information_schema.TABLES WHERE TABLE_SCHEMA = ? AND TABLE_TYPE = 'BASE TABLE'",
    [schema],
  );
  // Rights on the whole database would override the limits below.
  await connection.query(`REVOKE IF EXISTS SELECT, INSERT, UPDATE, DELETE ON \`${schema}\`.* FROM ${account}`);
  for (const { name } of rows) {
    const rights = name in LIMITED ? LIMITED[name] : FULL;
    await connection.query(`REVOKE IF EXISTS ${FULL} ON \`${schema}\`.\`${name}\` FROM ${account}`);
    if (rights) await connection.query(`GRANT ${rights} ON \`${schema}\`.\`${name}\` TO ${account}`);
  }
  process.stdout.write(`Database rights set for ${rows.length} tables in ${schema}.\n`);
} catch (error) {
  const { errno } = error as { errno?: number };
  if (errno !== 1044 && errno !== 1142 && errno !== 1410) throw error;
  process.stderr.write("The migration account may not pass on rights. Run: node scripts/upgrade-local-database.mjs\n");
  process.exitCode = 1;
} finally {
  await connection.end();
}
