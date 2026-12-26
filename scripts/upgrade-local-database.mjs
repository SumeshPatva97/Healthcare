// Brings a local database created during Phase 1 up to date. Safe to run more than once. No data is changed.
// New installs get the same result from infra/mysql/init.sh.
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const sql = `
GRANT ALL PRIVILEGES ON healtheasy.* TO 'healtheasy_migrator'@'%' WITH GRANT OPTION;
CREATE DATABASE IF NOT EXISTS healtheasy_test CHARACTER SET utf8mb4 COLLATE utf8mb4_0900_ai_ci;
GRANT ALL PRIVILEGES ON healtheasy_test.* TO 'healtheasy_migrator'@'%' WITH GRANT OPTION;
`;
const result = spawnSync("docker", ["compose", "exec", "-T", "mysql", "sh", "-c", 'MYSQL_PWD="$MYSQL_ROOT_PASSWORD" mysql -uroot'], {
  cwd: fileURLToPath(new URL("..", import.meta.url)),
  input: sql,
  stdio: ["pipe", "inherit", "inherit"],
});
if (result.error) console.error(`Docker could not be started: ${result.error.message}`);
else if (result.status === 0) console.log("The local database is up to date.");
process.exit(result.status ?? 1);
