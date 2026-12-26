import { z } from "zod";

const url = (...protocols: string[]) =>
  z.string().refine((value) => URL.canParse(value) && protocols.includes(new URL(value).protocol), {
    message: `Must be a URL starting with ${protocols.join(" or ")}`,
  });

// Browsers send origins without a trailing slash, so normalise before comparing.
const origin = url("http:", "https:").transform((value) => new URL(value).origin);
const key = z.string().regex(/^[0-9a-f]{64}$/, "Must be 64 hexadecimal characters");

const schema = z
  .object({
    NODE_ENV: z.enum(["development", "test", "production"]),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    LOG_LEVEL: z.enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"]).default("info"),
    STOREFRONT_ORIGIN: origin,
    ADMIN_ORIGIN: origin,
    DATABASE_URL: url("mysql:"),
    REDIS_URL: url("redis:", "rediss:"),
    SIGNING_KEY: key,
    DATA_ENCRYPTION_KEY: key,
    INTERNAL_API_KEY: key,
    MESSAGE_ADAPTER: z.enum(["local"]).default("local"),
    DOCUMENT_ADAPTER: z.enum(["local"]).default("local"),
    MEDIA_ADAPTER: z.enum(["local"]).default("local"),
    COURIER_ADAPTER: z.enum(["local"]).default("local"),
    PAYMENT_ADAPTER: z.enum(["local"]).default("local"),
    /** Address browsers use to load images from the local media adapter. */
    LOCAL_MEDIA_URL: url("http:", "https:").default("http://localhost:4000/v1/store/media"),
    LOCAL_DATA_DIR: z.string().min(1).default(".local"),
  })
  .superRefine((env, context) => {
    if (env.NODE_ENV !== "production") return;
    for (const name of ["STOREFRONT_ORIGIN", "ADMIN_ORIGIN"] as const) {
      if (!env[name].startsWith("https:")) context.addIssue({ code: "custom", path: [name], message: "Must start with https: in production" });
    }
    for (const name of ["MESSAGE_ADAPTER", "DOCUMENT_ADAPTER", "MEDIA_ADAPTER", "COURIER_ADAPTER", "PAYMENT_ADAPTER"] as const) {
      if (env[name] === "local") context.addIssue({ code: "custom", path: [name], message: "The local test adapter cannot run in production" });
    }
  });

export type Env = z.output<typeof schema>;

export function loadEnv(source: NodeJS.ProcessEnv): Env {
  const result = schema.safeParse(source);
  if (result.success) return result.data;

  // Only names and reasons are reported. Values may contain passwords.
  const problems = result.error.issues.map((issue) => `- ${issue.path.join(".")}: ${issue.message}`);
  throw new Error(`Invalid configuration:\n${problems.join("\n")}`);
}
