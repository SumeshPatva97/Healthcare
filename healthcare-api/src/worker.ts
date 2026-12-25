// Does regular work that must not depend on someone opening a page. Run it beside the API, from the same code.
import { loadEnv } from "./config/env.js";
import { createDatabase } from "./lib/dependencies.js";
import { createLogger } from "./lib/logger.js";
import { JOBS, runIfDue } from "./modules/jobs/jobs.js";

const TICK_MS = 5_000;
const env = loadEnv(process.env);
const logger = createLogger(env.LOG_LEVEL);
const db = createDatabase(env.DATABASE_URL);

let stopping = false;
let wake = () => {};
async function work() {
  logger.info({ jobs: JOBS.map(({ name }) => name) }, "The worker is running");
  while (!stopping) {
    for (const job of JOBS) {
      if (stopping) break;
      // A lost database must not end the worker. It tries again on the next round.
      await runIfDue({ db, logger }, job).catch((error: unknown) => logger.error({ err: error, job: job.name }, "The worker could not start a job"));
    }
    await new Promise<void>((resolve) => {
      wake = resolve;
      setTimeout(resolve, stopping ? 0 : TICK_MS);
    });
  }
  await db.$disconnect();
  process.exit(0);
}

function stop(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "Stopping");
  setTimeout(() => process.exit(1), 20_000).unref();
  wake();
}
process.on("SIGTERM", () => stop("SIGTERM"));
process.on("SIGINT", () => stop("SIGINT"));
void work();
