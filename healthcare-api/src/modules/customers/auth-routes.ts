import { currentPassword, customerPassword, email, linkToken, phone, text, twoFactorCode } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import { hashPassword } from "../../lib/password.js";
import type { Services } from "../../lib/services.js";
import { writeAudit } from "../audit/audit.js";
import { checkPassword, checkTwoFactorCode, setPasswordFromLink, upgradeSession } from "../identity/login.js";
import { clearSessionCookies, createSession, revokeSession, setSessionCookies } from "../identity/sessions.js";
import { consumeLink, issueLink } from "../identity/tokens.js";
import { hasTwoFactor } from "../identity/two-factor.js";
import { recordConsents } from "../privacy/consents.js";
import { customerActor, isDuplicate, sendVerificationLink } from "./helpers.js";

const stageView = z.object({ stage: z.enum(["complete", "two_factor"]) }).openapi("CustomerLoginStage");

const LOGIN_LIMIT = { limit: 30, windowSeconds: 300 };
const EMAIL_LIMIT = { limit: 10, windowSeconds: 900 };

type Registration = { name: string; email: string; phone?: string | undefined; passwordHash: string; marketingEmail: boolean };

export function customerAuthRoutes(services: Services): RouteDefinition[] {
  /** An existing account is never changed. Its owner is told by email instead, and the caller learns nothing. */
  async function register({ marketingEmail, ...data }: Registration, meta: Parameters<typeof writeAudit>[1]): Promise<void> {
    const { db, messenger, config, rateLimiter } = services;
    const existing = await db.customer.findUnique({ where: { email: data.email } });
    if (existing) {
      if (existing.status !== "ACTIVE" || !(await rateLimiter.allow(`already-registered:${existing.id}`, 3, 3600))) return;
      await messenger.email({
        to: existing.email,
        subject: "You already have a Healtheasy account",
        text: `Someone tried to create an account with this email, but one already exists.\n\nLog in: ${config.storefrontOrigin}/login\nChoose a new password: ${config.storefrontOrigin}/forgot-password\n\nIf this was not you, ignore this email.`,
      });
      return;
    }
    const customer = await db.$transaction(async (tx) => {
      const created = await tx.customer.create({ data: { ...data, phone: data.phone ?? null } });
      await recordConsents(tx, created.id, "registration", { TERMS: true, PRIVACY_POLICY: true, MARKETING_EMAIL: marketingEmail });
      await writeAudit(tx, meta, { actor: customerActor(created), action: "customer.registered", entity: { type: "customer", id: created.publicId } });
      return created;
    });
    sendVerificationLink(services, customer);
  }

  return [
    defineRoute({
      method: "post",
      path: "/v1/store/auth/register",
      summary: "Create a customer account",
      access: { kind: "public" },
      rateLimit: EMAIL_LIMIT,
      body: z.object({
        name: text(120),
        email,
        phone: phone.optional(),
        password: customerPassword,
        acceptTerms: z.literal(true, "Accept the terms and privacy policy to continue."),
        marketingEmail: z.boolean().default(false),
      }),
      responses: { 202: { description: "The same answer whether or not the email is already registered" } },
      async handler({ body, meta }) {
        const { password, name, email: address, phone: number, marketingEmail } = body;
        const passwordHash = await hashPassword(password);
        services.background(async () => {
          try {
            await register({ name, email: address, phone: number, passwordHash, marketingEmail }, meta);
          } catch (error) {
            // Two identical requests at the same moment. The first one created the account.
            if (!isDuplicate(error)) throw error;
          }
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/auth/verify",
      summary: "Confirm an email address and log in",
      access: { kind: "public" },
      rateLimit: LOGIN_LIMIT,
      // The password is needed too. Otherwise someone could register another person's email,
      // wait for them to open the link, and own a confirmed account in their name.
      body: z.object({ token: linkToken, password: currentPassword }),
      responses: { 200: { description: "Confirmed and logged in", schema: stageView } },
      async handler({ body, meta, res }) {
        const { db } = services;
        const link = await db.verificationToken.findFirst({
          where: { tokenHash: sha256(body.token), purpose: "verify-email", usedAt: null, expiresAt: { gt: new Date() } },
          include: { owner: true },
        });
        if (!link || link.owner.status !== "ACTIVE") {
          throw new AppError("VALIDATION_FAILED", "This link has expired or was already used. Log in to get a new one.");
        }
        const person = await checkPassword(services, "customer", meta, { email: link.owner.email, password: body.password, person: link.owner });
        const needsCode = await hasTwoFactor(db, "customer", person.id);
        const token = await db.$transaction(async (tx) => {
          await consumeLink(tx, "customer", "verify-email", body.token);
          const now = new Date();
          await tx.customer.update({ where: { id: person.id }, data: { emailVerifiedAt: person.emailVerifiedAt ?? now, lastLoginAt: now } });
          await writeAudit(tx, meta, { actor: customerActor(person), action: "customer.email_verified", entity: { type: "customer", id: person.publicId } });
          return createSession(tx, "customer", { ownerId: person.id, twoFactorAt: null, meta });
        });
        setSessionCookies(res, services, "customer", token);
        return { stage: needsCode ? "two_factor" : "complete" };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/auth/login",
      summary: "Log in with email and password",
      access: { kind: "public" },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ email, password: currentPassword }),
      responses: { 200: { description: "The next step", schema: stageView } },
      async handler({ body, meta, res }) {
        const { db } = services;
        const found = await db.customer.findFirst({ where: { email: body.email, status: "ACTIVE" } });
        const person = await checkPassword(services, "customer", meta, { ...body, person: found });
        if (!person.emailVerifiedAt) {
          // Only someone who knows the password sees this, so it does not reveal who is registered.
          sendVerificationLink(services, person);
          throw new AppError("FORBIDDEN", "Confirm your email first. We have sent you a new link.");
        }
        const needsCode = await hasTwoFactor(db, "customer", person.id);
        const token = await db.$transaction(async (tx) => {
          await tx.customer.update({ where: { id: person.id }, data: { lastLoginAt: new Date() } });
          await writeAudit(tx, meta, { actor: customerActor(person), action: "customer.password_accepted", entity: { type: "customer", id: person.publicId } });
          return createSession(tx, "customer", { ownerId: person.id, twoFactorAt: null, meta });
        });
        setSessionCookies(res, services, "customer", token);
        return { stage: needsCode ? "two_factor" : "complete" };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/auth/session",
      summary: "Where the current login stands",
      access: { kind: "customer", pending: true },
      responses: { 200: { description: "The next step", schema: stageView } },
      handler: ({ customer }) => ({ stage: customer.stage }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/auth/two-factor",
      summary: "Enter a code to finish login",
      access: { kind: "customer", pending: true },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ code: twoFactorCode }),
      responses: { 200: { description: "Logged in", schema: stageView } },
      async handler({ customer, body, meta, res }) {
        if (!customer.hasTwoFactor) throw new AppError("CONFLICT", "Two-factor login is not on for this account.");
        await checkTwoFactorCode(services, "customer", meta, customer, body.code);
        setSessionCookies(res, services, "customer", await upgradeSession(services, "customer", meta, customer, customer.session.id));
        return { stage: "complete" };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/auth/logout",
      summary: "Log out",
      access: { kind: "customer", pending: true },
      responses: { 204: { description: "Logged out" } },
      async handler({ customer, meta, res }) {
        await services.db.$transaction(async (tx) => {
          await revokeSession(tx, "customer", customer.session.id);
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.logged_out", entity: { type: "customer", id: customer.publicId } });
        });
        clearSessionCookies(res, services, "customer");
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/auth/forgot-password",
      summary: "Ask for a password reset link",
      access: { kind: "public" },
      rateLimit: EMAIL_LIMIT,
      body: z.object({ email }),
      responses: { 202: { description: "The same answer whether or not the account exists" } },
      handler({ body, meta }) {
        services.background(async () => {
          const { db, messenger, config, rateLimiter } = services;
          const person = await db.customer.findFirst({ where: { email: body.email, status: "ACTIVE" } });
          if (!person || !(await rateLimiter.allow(`password-reset:${person.id}`, 5, 3600))) return;
          const token = await db.$transaction(async (tx) => {
            await writeAudit(tx, meta, { actor: { type: "ANONYMOUS" }, action: "customer.password_reset_requested", entity: { type: "customer", id: person.publicId } });
            return issueLink(tx, "customer", person.id, "password-reset");
          });
          await messenger.email({
            to: person.email,
            subject: "Reset your Healtheasy password",
            text: `Open this link within one hour to choose a new password:\n${config.storefrontOrigin}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email. Your password has not changed.`,
          });
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/auth/reset-password",
      summary: "Choose a new password from an emailed link",
      access: { kind: "public" },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ token: linkToken, password: customerPassword }),
      responses: { 204: { description: "Password changed. Every session has ended." } },
      handler: ({ body, meta }) =>
        setPasswordFromLink(services, "customer", meta, { ...body, purpose: "password-reset" }, async (tx, id, passwordHash) => {
          const person = await tx.customer.findUniqueOrThrow({ where: { id } });
          if (person.status !== "ACTIVE") throw new AppError("FORBIDDEN", "This account is not active.");
          // Opening the emailed link also proves the address belongs to them.
          return tx.customer.update({ where: { id }, data: { passwordHash, emailVerifiedAt: person.emailVerifiedAt ?? new Date() } });
        }),
    }),
  ];
}
