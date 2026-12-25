// Runs every check that needs no database. Usage: node scripts/check.mjs [--build]
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = fileURLToPath(new URL("..", import.meta.url));
const apps = ["healthcare-api", "healthcare-storefront", "healthcare-admin-panel"];

function run({ name, command, cwd }) {
  return new Promise((resolve) => {
    const started = Date.now();
    let output = "";
    const child = spawn(command, { cwd, shell: true });
    child.stdout.on("data", (chunk) => (output += chunk));
    child.stderr.on("data", (chunk) => (output += chunk));
    child.on("close", (code) => {
      console.log(`${code === 0 ? "PASS" : "FAIL"}  ${name}  ${((Date.now() - started) / 1000).toFixed(1)}s`);
      if (code !== 0) console.log(output);
      resolve(code === 0);
    });
  });
}

async function runAll(tasks, limit) {
  const queue = [...tasks];
  const results = [];
  const worker = async () => {
    for (let task = queue.shift(); task; task = queue.shift()) results.push(await run(task));
  };
  await Promise.all(Array.from({ length: limit }, worker));
  return results.every(Boolean);
}

// Linting takes longest, so it starts first.
const checks = [
  { name: "design tokens", command: "node scripts/check-design.mjs", cwd: root },
  ...["lint", "typecheck", "test"].flatMap((task) =>
    apps.map((app) => ({ name: `${app} ${task}`, command: `npm run ${task}`, cwd: `${root}/${app}` })),
  ),
];
let passed = await runAll(checks, 3);

// Builds use the most memory, so they run one at a time.
if (process.argv.includes("--build")) {
  const builds = apps.map((app) => ({ name: `${app} build`, command: "npm run build", cwd: `${root}/${app}` }));
  passed = (await runAll(builds, 1)) && passed;
}
process.exit(passed ? 0 : 1);
