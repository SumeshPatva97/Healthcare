// Proves that a backup can be restored: saves a database, restores it under another name and compares every table.
// The original is only read. Usage: node scripts/check-restore.mjs [database]
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const source = process.argv[2] ?? "healtheasy";
const copy = "healtheasy_restore_check";
const file = `/tmp/${copy}.sql.gz`;
if (!/^\w+$/.test(source) || source === copy) throw new Error("Give the name of a database.");

/** Runs inside the database container, where the root password is known. */
function run(script, input) {
  const { status, stdout, stderr } = spawnSync("docker", ["compose", "exec", "-T", "mysql", "bash", "-c", `set -euo pipefail; export MYSQL_PWD="$MYSQL_ROOT_PASSWORD"; ${script}`], { cwd: root, input, encoding: "utf8", maxBuffer: 2 ** 26 });
  if (status !== 0) throw new Error(stderr || `Exit code ${status}`);
  return stdout.trim();
}
const query = (sql) => run("mysql -uroot -N", sql).split("\n").filter(Boolean);
const timed = (name, work) => {
  const start = Date.now();
  const result = work();
  console.log(`${name}: ${((Date.now() - start) / 1000).toFixed(1)}s`);
  return result;
};

/** Structure and content of a database, without its name. */
function describe(database) {
  const tables = query(`SELECT TABLE_NAME FROM information_schema.TABLES WHERE TABLE_SCHEMA = '${database}' AND TABLE_TYPE = 'BASE TABLE' ORDER BY 1`);
  if (!tables.length) throw new Error(`${database} has no tables.`);
  const checksums = query(`USE ${database}; CHECKSUM TABLE ${tables.map((name) => `\`${name}\``).join(", ")}`);
  const parts = query(`
    SELECT 'column', TABLE_NAME, COLUMN_NAME, COLUMN_TYPE, IS_NULLABLE, COLUMN_DEFAULT, COLLATION_NAME, GENERATION_EXPRESSION FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = '${database}' ORDER BY 2, ORDINAL_POSITION;
    SELECT 'index', TABLE_NAME, INDEX_NAME, SEQ_IN_INDEX, COLUMN_NAME, NON_UNIQUE FROM information_schema.STATISTICS WHERE TABLE_SCHEMA = '${database}' ORDER BY 2, 3, 4;
    SELECT 'foreign key', TABLE_NAME, CONSTRAINT_NAME, REFERENCED_TABLE_NAME, DELETE_RULE, UPDATE_RULE FROM information_schema.REFERENTIAL_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = '${database}' ORDER BY 2, 3;
    SELECT 'check', CONSTRAINT_NAME, CHECK_CLAUSE FROM information_schema.CHECK_CONSTRAINTS WHERE CONSTRAINT_SCHEMA = '${database}' ORDER BY 2;
    SELECT 'trigger', TRIGGER_NAME, EVENT_MANIPULATION, ACTION_STATEMENT FROM information_schema.TRIGGERS WHERE TRIGGER_SCHEMA = '${database}' ORDER BY 2`);
  return { tables: tables.length, lines: [...checksums.map((line) => line.replace(`${database}.`, "")), ...parts] };
}

try {
  timed("Backup", () => run(`mysqldump -uroot --single-transaction --no-tablespaces --triggers --routines --events --hex-blob ${source} | gzip > ${file}`));
  console.log(`Size: ${(Number(run(`stat -c %s ${file}`)) / 2 ** 20).toFixed(1)} MB`);
  timed("Restore", () => run(`mysql -uroot -e 'DROP DATABASE IF EXISTS ${copy}; CREATE DATABASE ${copy} CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci'; gunzip -c ${file} | mysql -uroot ${copy}`));
  const [before, after] = timed("Compare", () => [describe(source), describe(copy)]);
  const differences = [...before.lines.filter((line) => !after.lines.includes(line)), ...after.lines.filter((line) => !before.lines.includes(line))];
  if (differences.length) {
    console.log(`FAIL: ${differences.length} differences. Changes made while this ran also count, so stop the apps and try again.\n${differences.slice(0, 20).join("\n")}`);
    process.exitCode = 1;
  } else console.log(`PASS: ${before.tables} tables are the same in structure and content.`);
} finally {
  run(`rm -f ${file}; mysql -uroot -e 'DROP DATABASE IF EXISTS ${copy}'`);
}
