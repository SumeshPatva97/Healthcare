import { currentPassword, email, linkToken, publicId, recoveryCodes, staffPassword, twoFactorCode, twoFactorSetup } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { ROLE_KEYS } from "../access/catalogue.js";
import { loadStaff } from "../access/staff-principal.js";
import { writeAudit } from "../audit/audit.js";
import { checkPassword, checkTwoFactorCode, finishTwoFactorSetup, setPasswordFromLink, upgradeSession } from "../identity/login.js";
import { clearSessionCookies, createSession, findSession, revokeSession, setSessionCookies } from "../identity/sessions.js";
import { issueLink } from "../identity/tokens.js";
import { startSetup } from "../identity/two-factor.js";

const stage = z.enum(["complete", "two_factor", "two_factor_setup"]);
const stageView = z.object({ stage }).openapi("LoginStage");
const meView = z
  .object({
    id: publicId,
    name: z.string(),
    email: z.string(),
    role: z.enum(ROLE_KEYS),
    stage,
    hasTwoFactor: z.boolean(),
    permissions: z.array(z.string()),
  })
  .openapi("StaffSession");

const LOGIN_LIMIT = { limit: 30, windowSeconds: 300 };

export function staffAuthRoutes(services: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/login",
      summary: "Log in with email and password",
      access: { kind: "public" },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ email, password: currentPassword }),
      responses: { 200: { description: "The next step", schema: stageView } },
      async handler({ body, meta, res }) {
        const { db } = services;
        const found = await db.staffUser.findFirst({ where: { email: body.email, status: "ACTIVE" } });
        const person = await checkPassword(services, "staff", meta, { ...body, person: found });
        const token = await db.$transaction(async (tx) => {
          await tx.staffUser.update({ where: { id: person.id }, data: { lastLoginAt: new Date() } });
          await writeAudit(tx, meta, { actor: { type: "STAFF", id: person.publicId }, action: "staff.password_accepted", entity: { type: "staff", id: person.publicId } });
          return createSession(tx, "staff", { ownerId: person.id, twoFactorAt: null, meta });
        });
        const session = await findSession(db, "staff", token);
        const staff = session && (await loadStaff(db, session));
        if (!staff) throw new AppError("UNAUTHENTICATED", "Please log in.");
        setSessionCookies(res, services, "staff", token);
        return { stage: staff.stage };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/auth/session",
      summary: "Who is logged in, and what they may do",
      access: { kind: "staff-self", pending: true },
      responses: { 200: { description: "The current employee", schema: meView } },
      handler: ({ staff }) => ({
        ...staff,
        id: staff.publicId,
        // Nothing is revealed about access until login is finished.
        permissions: staff.stage === "complete" ? [...staff.permissions] : [],
      }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/two-factor",
      summary: "Enter a code to finish login, or to confirm a sensitive action",
      access: { kind: "staff-self", pending: true },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ code: twoFactorCode }),
      responses: { 200: { description: "Confirmed", schema: stageView } },
      async handler({ staff, body, meta, res }) {
        if (!staff.hasTwoFactor) throw new AppError("CONFLICT", "Set up two-factor login first.");
        await checkTwoFactorCode(services, "staff", meta, staff, body.code);
        setSessionCookies(res, services, "staff", await upgradeSession(services, "staff", meta, staff, staff.session.id));
        return { stage: "complete" };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/two-factor/setup",
      summary: "Get a secret for an authenticator app",
      access: { kind: "staff-self", pending: true },
      rateLimit: LOGIN_LIMIT,
      responses: { 200: { description: "Shown once. 2FA is on only after confirmation.", schema: twoFactorSetup } },
      handler: ({ staff }) => services.db.$transaction((tx) => startSetup(tx, services.keys, "staff", staff.id, staff.email)),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/two-factor/confirm",
      summary: "Turn on 2FA and receive recovery codes",
      access: { kind: "staff-self", pending: true },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ code: twoFactorCode }),
      responses: { 200: { description: "Recovery codes, shown once", schema: recoveryCodes } },
      async handler({ staff, body, meta, res }) {
        const result = await finishTwoFactorSetup(services, "staff", meta, staff, body.code);
        setSessionCookies(res, services, "staff", result.token);
        return result;
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/logout",
      summary: "Log out",
      access: { kind: "staff-self", pending: true },
      responses: { 204: { description: "Logged out" } },
      async handler({ staff, meta, res }) {
        await services.db.$transaction(async (tx) => {
          await revokeSession(tx, "staff", staff.session.id);
          await writeAudit(tx, meta, { actor: { type: "STAFF", id: staff.publicId }, action: "staff.logged_out", entity: { type: "staff", id: staff.publicId } });
        });
        clearSessionCookies(res, services, "staff");
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/forgot-password",
      summary: "Ask for a password reset link",
      access: { kind: "public" },
      rateLimit: { limit: 10, windowSeconds: 900 },
      body: z.object({ email }),
      responses: { 202: { description: "The same answer whether or not the account exists" } },
      handler({ body, meta }) {
        services.background(async () => {
          const { db, messenger, config, rateLimiter } = services;
          const person = await db.staffUser.findFirst({ where: { email: body.email, status: "ACTIVE" } });
          if (!person || !(await rateLimiter.allow(`staff-password-reset:${person.id}`, 5, 3600))) return;
          const token = await db.$transaction(async (tx) => {
            await writeAudit(tx, meta, { actor: { type: "ANONYMOUS" }, action: "staff.password_reset_requested", entity: { type: "staff", id: person.publicId } });
            return issueLink(tx, "staff", person.id, "password-reset");
          });
          await messenger.email({
            to: person.email,
            subject: "Reset your Healtheasy Admin password",
            text: `Open this link within one hour to choose a new password:\n${config.adminOrigin}/reset-password?token=${token}\n\nIf you did not ask for this, ignore this email.`,
          });
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/reset-password",
      summary: "Choose a new password from an emailed link",
      access: { kind: "public" },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ token: linkToken, password: staffPassword }),
      responses: { 204: { description: "Password changed. Every session has ended." } },
      handler: ({ body, meta }) =>
        setPasswordFromLink(services, "staff", meta, { ...body, purpose: "password-reset" }, async (tx, id, passwordHash) => {
          const person = await tx.staffUser.update({ where: { id }, data: { passwordHash } });
          if (person.status !== "ACTIVE") throw new AppError("FORBIDDEN", "This account is not active.");
          return person;
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/auth/accept-invite",
      summary: "Accept an invitation and choose a password",
      access: { kind: "public" },
      rateLimit: LOGIN_LIMIT,
      body: z.object({ token: linkToken, password: staffPassword }),
      responses: { 204: { description: "The account is ready to log in" } },
      handler: ({ body, meta }) =>
        setPasswordFromLink(services, "staff", meta, { ...body, purpose: "invite" }, async (tx, id, passwordHash) => {
          const accepted = await tx.staffUser.updateMany({ where: { id, status: "INVITED" }, data: { passwordHash, status: "ACTIVE" } });
          if (accepted.count !== 1) throw new AppError("CONFLICT", "This invitation can no longer be used.");
          return tx.staffUser.findUniqueOrThrow({ where: { id } });
        }),
    }),
  ];
}
