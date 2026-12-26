import { OpenAPIRegistry, OpenApiGeneratorV31 } from "@asteasolutions/zod-to-openapi";
import express, { Router, type Request, type Response } from "express";
import type { ZodObject, ZodType } from "zod";
import type { AnswerMemory } from "../lib/answer-memory.js";
import type { CourierMessage } from "../lib/courier.js";
import { AppError } from "../lib/errors.js";
import type { PaymentMessage } from "../lib/payments.js";
import type { Permission } from "../modules/access/catalogue.js";
import type { StaffPrincipal } from "../modules/access/staff-principal.js";
import type { RequestMeta } from "../modules/audit/audit.js";
import type { CustomerPrincipal } from "../modules/customers/principal.js";
import { z } from "./openapi.js";

type Area = "health" | "store" | "admin" | "webhooks";

/** Who may call a route. There is no default, so forgetting it is a compile error. */
export type Access =
  | { kind: "public" }
  /** Open to everyone. The customer is given when someone is logged in, and is null otherwise. */
  | { kind: "visitor" }
  /** `pending` also admits someone who has given a password but not yet a 2FA code. */
  | { kind: "customer"; pending?: true }
  /** `recentTwoFactor` asks for a fresh 2FA code before a sensitive action. */
  | { kind: "staff"; permission: Permission; recentTwoFactor?: true }
  /** An employee's own login and account. Allowed only under /v1/admin/auth/. */
  | { kind: "staff-self"; pending?: true }
  /** Anyone who may buy: a logged-in customer, or a guest known only by the cart cookie. */
  | { kind: "shopper" }
  /** A message from a provider. Its signature is checked before the handler runs. */
  | { kind: "signature"; from: "payments" | "courier" };

export type RateLimit = { limit: number; windowSeconds: number };

/** `guest` is the secret in the cart cookie of a visitor who is not logged in. */
export type Shopper = { customer: CustomerPrincipal | null; guest: string | null };

type PrincipalFor<A extends Access> = A extends { kind: "staff" | "staff-self" }
  ? { staff: StaffPrincipal }
  : A extends { kind: "customer" }
    ? { customer: CustomerPrincipal }
    : A extends { kind: "visitor" }
      ? { customer: CustomerPrincipal | null }
      : A extends { kind: "shopper" }
        ? Shopper
        : A extends { kind: "signature"; from: "payments" }
          ? { message: PaymentMessage }
          : A extends { kind: "signature" }
            ? { message: CourierMessage }
            : object;

type Input<S> = S extends ZodType ? z.output<S> : undefined;

export type RouteContext = { req: Request; res: Response; meta: RequestMeta };

type RouteBase = {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: `/v1/${Area}/${string}`;
  summary: string;
  rateLimit?: RateLimit;
  /** People who are not logged in may get an answer that is some seconds old. The answer must depend only on the path and query. */
  remember?: true;
  /** Accepts a file as the raw request body, up to this size. */
  rawBodyLimit?: string;
  /** For the few routes that take more than the usual 100 kB of JSON, such as a long article. */
  jsonLimit?: "1mb";
  /** `schema` also filters the response, so a field that is not declared never leaves the API. */
  responses: Record<number, { description: string; schema?: ZodType }>;
};

export type RouteDefinition = RouteBase & {
  access: Access;
  params?: ZodObject;
  query?: ZodObject;
  body?: ZodType;
  handler: (context: never) => unknown;
};

type RouteInput<A extends Access, P, Q, B> = RouteBase & {
  access: A;
  params?: P;
  query?: Q;
  body?: B;
  handler: (context: RouteContext & PrincipalFor<A> & { params: Input<P>; query: Input<Q>; body: Input<B> }) => unknown;
};

/** Connects the types of the declared access and schemas to the handler. */
export function defineRoute<
  const A extends Access,
  P extends ZodObject | undefined = undefined,
  Q extends ZodObject | undefined = undefined,
  B extends ZodType | undefined = undefined,
>(route: RouteInput<A, P, Q, B>): RouteDefinition {
  return route as unknown as RouteDefinition;
}

/** Lets a handler choose a status other than the first one declared. */
export class Reply {
  constructor(
    readonly status: number,
    readonly body: unknown,
  ) {}
}

export const errorSchema = z
  .object({
    error: z.object({
      code: z.string(),
      message: z.string(),
      requestId: z.string(),
      fields: z.array(z.object({ path: z.string(), message: z.string() })).optional(),
    }),
  })
  .openapi("Error");

const PUBLIC_ADMIN_ROUTES = new Set([
  "/v1/admin/auth/login",
  "/v1/admin/auth/accept-invite",
  "/v1/admin/auth/forgot-password",
  "/v1/admin/auth/reset-password",
]);

export function assertSafeAccess({ method, path, access, remember }: Pick<RouteDefinition, "method" | "path" | "access" | "remember">): void {
  const name = `${method.toUpperCase()} ${path}`;
  const ownAccount = access.kind === "staff-self" && path.startsWith("/v1/admin/auth/");
  if (path.startsWith("/v1/admin/") && access.kind !== "staff" && !ownAccount && !PUBLIC_ADMIN_ROUTES.has(path)) {
    throw new Error(`${name} is an admin route and must declare a staff permission`);
  }
  // The answer can hold business prices, so it may only be read.
  if (access.kind === "visitor" && method !== "get") throw new Error(`${name} must be a GET to be open to visitors`);
  if (remember && (method !== "get" || (access.kind !== "public" && access.kind !== "visitor"))) throw new Error(`${name} may not be remembered`);
  if (!path.startsWith("/v1/admin/") && (access.kind === "staff" || access.kind === "staff-self")) {
    throw new Error(`${name} uses staff access outside /v1/admin/`);
  }
  if (path.startsWith("/v1/webhooks/") && access.kind !== "signature") {
    throw new Error(`${name} is a webhook and must verify a signature`);
  }
}

export type Guard = {
  meta(req: Request): RequestMeta;
  /** Applies rate limits, login, CSRF and permission checks, or throws. */
  authorise(req: Request, route: RouteDefinition, meta: RequestMeta): Promise<object>;
  /** Checks who sent a provider's message, or throws. Needs the exact bytes that were sent. */
  verify(req: Request, from: "payments" | "courier"): object;
};

/** Used when no guard is given: only public routes work. */
const closedGuard: Guard = {
  meta: (req) => ({ requestId: String(req.id), ip: null, userAgent: null }),
  async authorise(_req, { access }) {
    if (access.kind === "visitor") return { customer: null };
    if (access.kind === "shopper") return { customer: null, guest: null };
    if (access.kind !== "public") throw new AppError("UNAUTHENTICATED", "Please log in.");
    return {};
  },
  verify() {
    throw new AppError("UNAUTHENTICATED", "The signature could not be verified.");
  },
};

export function buildRouter(routes: RouteDefinition[], guard: Guard = closedGuard, memory?: AnswerMemory): Router {
  const router = Router();
  const seen = new Set<string>();
  const json = express.json({ limit: "100kb" });

  for (const route of routes) {
    assertSafeAccess(route);
    const name = `${route.method} ${route.path}`;
    if (seen.has(name)) throw new Error(`Route registered twice: ${name}`);
    seen.add(name);

    const { access } = route;
    const rawLimit = access.kind === "signature" ? "1mb" : route.rawBodyLimit;
    const readBody = rawLimit ? express.raw({ type: () => true, limit: rawLimit }) : route.jsonLimit ? express.json({ limit: route.jsonLimit }) : json;
    const defaultStatus = Number(Object.keys(route.responses)[0]);

    router[route.method](
      route.path.replace(/\{(\w+)\}/g, ":$1"),
      // Access is decided before the body is read.
      async (req, res, next) => {
        const meta = guard.meta(req);
        res.locals.context = { req, res, meta, ...(await guard.authorise(req, route, meta)) };
        next();
      },
      readBody,
      async (req, res) => {
        const context = {
          ...res.locals.context,
          ...(access.kind === "signature" && guard.verify(req, access.from)),
          params: route.params?.parse(req.params),
          query: route.query?.parse(req.query),
          body: access.kind === "signature" ? undefined : route.body?.parse(req.body ?? {}),
        };
        const work = async () => route.handler(context as never);
        const shared = route.remember && !context.customer && memory;
        const result = await (shared ? shared(JSON.stringify([route.path, context.params, context.query]), work) : work());
        const { status, body } = result instanceof Reply ? result : { status: defaultStatus, body: result };
        if (body instanceof Buffer) return void res.status(status).end(body);
        const schema = route.responses[status]?.schema;
        if (!schema) return void res.status(status).end();
        const output = schema.safeParse(body);
        // Not a ZodError, which would be reported as the caller's mistake.
        if (!output.success) throw new Error(`Response of ${name} does not match its schema: ${output.error.message}`);
        res.status(status).json(output.data);
      },
    );
  }
  return router;
}

export function buildOpenApiDocument(routes: RouteDefinition[]) {
  const registry = new OpenAPIRegistry();
  registry.register("Error", errorSchema);

  for (const { method, path, summary, params, query, body, rawBodyLimit, responses } of routes) {
    registry.registerPath({
      method,
      path,
      summary,
      request: {
        ...(params && { params }),
        ...(query && { query }),
        ...(body && { body: { required: true, content: { "application/json": { schema: body } } } }),
        ...(rawBodyLimit && {
          body: { required: true, content: { "application/octet-stream": { schema: { type: "string", format: "binary" } } } },
        }),
      },
      responses: {
        ...Object.fromEntries(
          Object.entries(responses).map(([status, { description, schema }]) => [
            status,
            { description, ...(schema && { content: { "application/json": { schema } } }) },
          ]),
        ),
        default: { description: "Any failure", content: { "application/json": { schema: errorSchema } } },
      },
    });
  }

  return new OpenApiGeneratorV31(registry.definitions).generateDocument({
    openapi: "3.1.0",
    info: { title: "Healtheasy API", version: "0.10.0" },
  });
}
