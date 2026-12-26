// Does regular work that must not depend on someone opening a page. Run it beside the API, from the same code.
import { loadEnv } from "./config/env.js";
import { JOBS, runIfDue } from "./modules/jobs/jobs.js";
import { startServices } from "./start-services.js";

const TICK_MS = 5_000;
const { services, stop: disconnect } = startServices(loadEnv(process.env));
const { logger } = services;

let stopping = false;
let wake = () => {};
async function work() {
  logger.info({ jobs: JOBS.map(({ name }) => name) }, "The worker is running");
  while (!stopping) {
    for (const job of JOBS) {
      if (stopping) break;
      // A lost database must not end the worker. It tries again on the next round.
      await runIfDue(services, job).catch((error: unknown) => logger.error({ err: error, job: job.name }, "The worker could not start a job"));
    }
    await new Promise<void>((resolve) => {
      wake = resolve;
      setTimeout(resolve, stopping ? 0 : TICK_MS);
    });
  }
  await disconnect();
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
