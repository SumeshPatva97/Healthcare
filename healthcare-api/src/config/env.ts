import { z } from "zod";

const url = (...protocols: string[]) =>
  z.string().refine((value) => URL.canParse(value) && protocols.includes(new URL(value).protocol), {
    message: `Must be a URL starting with ${protocols.join(" or ")}`,
  });

// Browsers send origins without a trailing slash, so normalise before comparing.
const origin = url("http:", "https:").transform((value) => new URL(value).origin);

const schema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
  STOREFRONT_ORIGIN: origin,
  ADMIN_ORIGIN: origin,
  DATABASE_URL: url("mysql:"),
  REDIS_URL: url("redis:", "rediss:"),
});

export type Env = z.output<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  // Only names and reasons are reported. Values may contain passwords.
  const problems = result.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid configuration:\n${problems.join("\n")}`);
}
