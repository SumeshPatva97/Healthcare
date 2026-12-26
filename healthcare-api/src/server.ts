import { loadEnv } from "./config/env.js";
import { createApp } from "./http/app.js";
import { startServices } from "./start-services.js";

const env = loadEnv(process.env);
const { services, stop } = startServices(env);
const { logger } = services;
const app = createApp(services);

const server = app.listen(env.PORT, (error?: Error) => {
  if (error) {
    logger.fatal({ err: error }, "The API could not start");
    process.exit(1);
  }
  logger.info({ port: env.PORT }, "The API is running");
});

let stopping = false;
function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  logger.info({ signal }, "Stopping");
  setTimeout(() => process.exit(1), 10_000).unref();
  server.close(async () => {
    await stop();
    process.exit(0);
  });
}
process.on("SIGTERM", () => shutdown("SIGTERM"));
process.on("SIGINT", () => shutdown("SIGINT"));
