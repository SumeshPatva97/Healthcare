import type { Request } from "express";
import { isIP } from "node:net";
import { safeEqual } from "../lib/crypto.js";
import { AppError } from "../lib/errors.js";
import type { Services } from "../lib/services.js";
import { loadStaff, type StaffPrincipal } from "../modules/access/staff-principal.js";
import type { RequestMeta } from "../modules/audit/audit.js";
import { loadCustomer } from "../modules/customers/principal.js";
import type { Realm } from "../modules/identity/realm.js";
import { cookieNames, csrfToken, findSession, readCookie } from "../modules/identity/sessions.js";
import { cartCookie } from "../modules/cart/cookie.js";
import type { Guard } from "./routes.js";

export const RECENT_TWO_FACTOR_MS = 10 * 60_000;
export const hasRecentTwoFactor = ({ session }: StaffPrincipal) => Date.now() - (session.twoFactorAt?.getTime() ?? 0) <= RECENT_TWO_FACTOR_MS;

export function createGuard(services: Services): Guard {
  const { db, keys, rateLimiter, config } = services;

  /** The websites call the API for the browser and pass on its address. Only they know the internal key. */
  function meta(req: Request): RequestMeta {
    const trusted = safeEqual(req.get("x-internal-key") ?? "", config.internalApiKey);
    const forwarded = trusted ? req.get("x-client-ip") : undefined;
    const userAgent = (trusted && req.get("x-client-user-agent")) || req.get("user-agent");
    return {
      requestId: String(req.id),
      ip: forwarded && isIP(forwarded) ? forwarded : (req.socket.remoteAddress ?? null),
      userAgent: userAgent?.slice(0, 255) ?? null,
    };
  }

  async function login(req: Request, realm: Realm) {
    const token = readCookie(req.headers.cookie, cookieNames(realm, config.production).session);
    const session = token && (await findSession(db, realm, token));
    if (!token || !session) throw new AppError("UNAUTHENTICATED", "Please log in.");
    if (req.method !== "GET" && !safeEqual(req.get("x-csrf-token") ?? "", csrfToken(keys, token))) {
      throw new AppError("FORBIDDEN", "This request could not be confirmed. Refresh the page and try again.");
    }
    return session;
  }

  return {
    meta,
    async authorise(req, { access, path, rateLimit, method }, { ip }) {
      const origin = req.get("origin");
      const expected = path.startsWith("/v1/admin/") ? config.adminOrigin : config.storefrontOrigin;
      if (req.method !== "GET" && origin && origin !== expected && access.kind !== "signature") {
        throw new AppError("FORBIDDEN", "This request came from an unexpected website.");
      }
      if (rateLimit && !(await rateLimiter.allow(`${method}:${path}:${ip}`, rateLimit.limit, rateLimit.windowSeconds))) {
        throw new AppError("RATE_LIMITED", "Too many attempts. Please wait a few minutes and try again.");
      }

      if (access.kind === "public") return {};
      if (access.kind === "visitor") {
        const token = readCookie(req.headers.cookie, cookieNames("customer", config.production).session);
        const session = token && (await findSession(db, "customer", token));
        const customer = session ? await loadCustomer(db, session) : null;
        return { customer: customer?.stage === "complete" ? customer : null };
      }
      if (access.kind === "shopper") {
        const guest = readCookie(req.headers.cookie, cartCookie(config.production));
        const { session: name } = cookieNames("customer", config.production);
        if (!readCookie(req.headers.cookie, name)) return { customer: null, guest };
        // Someone who sends a login must also prove that the request came from our site.
        const session = await login(req, "customer").catch((error: unknown) => {
          if (error instanceof AppError && error.code === "UNAUTHENTICATED") return null;
          throw error;
        });
        const customer = session && (await loadCustomer(db, session));
        return { customer: customer?.stage === "complete" ? customer : null, guest };
      }
      // The body has not been read yet. `verify` checks it before the handler runs.
      if (access.kind === "signature") return {};

      if (access.kind === "customer") {
        const customer = await loadCustomer(db, await login(req, "customer"));
        if (!customer) throw new AppError("UNAUTHENTICATED", "Please log in.");
        if (customer.stage !== "complete" && !access.pending) throw new AppError("UNAUTHENTICATED", "Enter your two-factor code to continue.");
        return { customer };
      }

      const staff = await loadStaff(db, await login(req, "staff"));
      if (!staff) throw new AppError("UNAUTHENTICATED", "Please log in.");
      const pendingAllowed = access.kind === "staff-self" && access.pending;
      if (staff.stage !== "complete" && !pendingAllowed) throw new AppError("UNAUTHENTICATED", "Finish two-factor login to continue.");
      if (access.kind === "staff") {
        if (!staff.permissions.has(access.permission)) throw new AppError("FORBIDDEN", "You do not have permission to do this.");
        if (access.recentTwoFactor && !hasRecentTwoFactor(staff)) {
          throw new AppError("REAUTHENTICATION_REQUIRED", "Enter a new two-factor code to confirm this change.");
        }
      }
      return { staff };
    },
    verify(req, from) {
      const body: Buffer = Buffer.isBuffer(req.body) ? req.body : Buffer.alloc(0);
      const message = services[from].readMessage(req.headers, body);
      if (!message) {
        services.logger.warn({ from }, "A provider message with a wrong signature was refused");
        throw new AppError("UNAUTHENTICATED", "The signature could not be verified.");
      }
      return { message };
    },
  };
}
