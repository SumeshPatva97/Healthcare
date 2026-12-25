// Starts the local database, Redis and all three apps. Press Ctrl+C to stop the apps.
import { spawn, spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
if (!existsSync(`${root}/.env`)) {
  console.error("Run this first: node scripts/setup-local.mjs");
  process.exit(1);
}
const services = spawnSync("docker compose up -d --wait", { cwd: root, shell: true, stdio: "inherit" });
if (services.status !== 0) {
  console.error("The database did not start. Check that Docker Desktop is open.");
  process.exit(1);
}
for (const app of ["healthcare-api", "healthcare-storefront", "healthcare-admin-panel"]) {
  spawn("npm run dev", { cwd: `${root}/${app}`, shell: true, stdio: "inherit" });
}
console.log("\nStore: http://localhost:3000   Admin: http://localhost:3001   API: http://localhost:4000/v1/health/ready\n");
