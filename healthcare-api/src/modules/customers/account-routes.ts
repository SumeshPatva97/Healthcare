import { randomUUID } from "node:crypto";
import {
  currentPassword,
  customerPassword,
  dateTime,
  email,
  idParams,
  linkToken,
  phone,
  publicId,
  recoveryCodes,
  sessionView,
  text,
  twoFactorCode,
  twoFactorSetup,
} from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { CustomerAddress } from "../../generated/prisma/client.js";
import { sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import { hashPassword } from "../../lib/password.js";
import type { Services, Transaction } from "../../lib/services.js";
import { diff, writeAudit } from "../audit/audit.js";
import { checkPassword, checkTwoFactorCode, finishTwoFactorSetup, listSessions, turnOffTwoFactor } from "../identity/login.js";
import { createSession, revokeAllSessions, setSessionCookies } from "../identity/sessions.js";
import { checkCode, issueCode } from "../identity/tokens.js";
import { hasTwoFactor, startSetup } from "../identity/two-factor.js";
import { STATE_CODES } from "../organisations/gstin.js";
import { closeEmailChange, confirmPassword, customerActor, fieldError, findEmailChange, isDuplicate, issueEmailChange, lockCustomer } from "./helpers.js";
import type { CustomerPrincipal } from "./principal.js";

const MAX_ADDRESSES = 20;
const CODE_LIMIT = { limit: 30, windowSeconds: 300 };

const accountView = z
  .object({
    id: publicId,
    name: z.string(),
    email: z.string(),
    phone: z.string().nullable(),
    phoneVerified: z.boolean(),
    hasTwoFactor: z.boolean(),
    business: z.object({ id: publicId, legalName: z.string() }).nullable(),
    createdAt: dateTime,
  })
  .openapi("Account");

const addressInput = z.object({
  name: text(120),
  phone,
  line1: text(200),
  line2: z.string().trim().max(200).nullish().transform((value) => value || null),
  city: text(100),
  stateCode: z.enum(STATE_CODES, "Choose a state."),
  pincode: z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code."),
  isDefault: z.boolean().default(false),
});

const addressView = z
  .object({
    id: publicId,
    name: z.string(),
    phone: z.string(),
    line1: z.string(),
    line2: z.string().nullable(),
    city: z.string(),
    stateCode: z.enum(STATE_CODES),
    pincode: z.string(),
    isDefault: z.boolean(),
  })
  .openapi("Address");

const showAddress = ({ publicId: id, ...address }: CustomerAddress) => ({ ...address, id });

const usedLink = () => new AppError("VALIDATION_FAILED", "This link has expired or can no longer be used. Log in and ask for a new one.");

export function customerAccountRoutes(services: Services): RouteDefinition[] {
  const { db } = services;

  async function showAccount(customer: CustomerPrincipal) {
    const row = await db.customer.findUniqueOrThrow({ where: { id: customer.id } });
    return {
      id: row.publicId,
      name: row.name,
      email: row.email,
      phone: row.phone,
      phoneVerified: row.verifiedPhone !== null,
      hasTwoFactor: customer.hasTwoFactor,
      business: customer.business && { id: customer.business.publicId, legalName: customer.business.legalName },
      createdAt: row.createdAt.toISOString(),
    };
  }

  /** The old address always gets the same notice, and the caller never learns whether the new one is taken. */
  async function sendEmailChange(from: string, to: string, token: string): Promise<void> {
    const { messenger, config } = services;
    await messenger.email({
      to: from,
      subject: "Someone asked to change your Healtheasy email",
      text: "Someone who is logged in to your Healtheasy account asked to use a different email address. The change happens only after the new address is confirmed.\n\nIf this was you, there is nothing to do here. If it was not, change your password now. That also stops this change.",
    });
    const taken = await db.customer.findUnique({ where: { email: to } });
    if (taken) {
      if (taken.status !== "ACTIVE") return;
      await messenger.email({
        to,
        subject: "You already have a Healtheasy account",
        text: `Someone asked to use this email for another Healtheasy account, but it already has one. Nothing has changed.\n\nLog in: ${config.storefrontOrigin}/login\nChoose a new password: ${config.storefrontOrigin}/forgot-password\n\nIf this was not you, ignore this email.`,
      });
      return;
    }
    await messenger.email({
      to,
      subject: "Confirm your new email for Healtheasy",
      text: `Open this link within 24 hours to use this email for your Healtheasy account. You will need your password:\n${config.storefrontOrigin}/confirm-email?token=${token}\n\nIf you did not ask for this, ignore this email.`,
    });
  }

  const clearDefault = (tx: Transaction, customerId: bigint) =>
    tx.customerAddress.updateMany({ where: { customerId, isDefault: true }, data: { isDefault: false } });

  async function findAddress(tx: Transaction, customer: CustomerPrincipal, id: string) {
    const address = await tx.customerAddress.findFirst({ where: { publicId: id, customerId: customer.id } });
    if (!address) throw new AppError("NOT_FOUND", "We could not find that address.");
    return address;
  }

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/account",
      summary: "The customer's profile",
      access: { kind: "customer" },
      responses: { 200: { description: "The profile", schema: accountView } },
      handler: ({ customer }) => showAccount(customer),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/store/account",
      summary: "Change name or phone",
      access: { kind: "customer" },
      body: z.object({ name: text(120).optional(), phone: phone.nullable().openapi({ type: ["string", "null"] }).optional() }),
      responses: { 200: { description: "The updated profile", schema: accountView } },
      async handler({ customer, body, meta }) {
        await db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const before = await tx.customer.findUniqueOrThrow({ where: { id: customer.id } });
          const changes = diff({ name: before.name, phone: before.phone }, body);
          if (!changes) return;
          await tx.customer.update({
            where: { id: customer.id },
            data: {
              ...(body.name !== undefined && { name: body.name }),
              // A new number must be verified again.
              ...("phone" in changes && { phone: body.phone ?? null, verifiedPhone: null }),
            },
          });
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.profile_updated", entity: { type: "customer", id: customer.publicId }, changes });
        });
        return showAccount(customer);
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/password",
      summary: "Change the password and end every other session",
      access: { kind: "customer" },
      rateLimit: CODE_LIMIT,
      body: z.object({ currentPassword, newPassword: customerPassword }),
      responses: { 204: { description: "Password changed" } },
      async handler({ customer, body, meta }) {
        await confirmPassword(services, meta, customer, body.currentPassword, "currentPassword");
        const passwordHash = await hashPassword(body.newPassword);
        await db.$transaction(async (tx) => {
          await tx.customer.update({ where: { id: customer.id }, data: { passwordHash } });
          await revokeAllSessions(tx, "customer", customer.id, customer.session.id);
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.password_changed", entity: { type: "customer", id: customer.publicId } });
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/email",
      summary: "Ask to change the email address",
      access: { kind: "customer" },
      rateLimit: CODE_LIMIT,
      body: z.object({ newEmail: email, currentPassword, code: twoFactorCode.optional() }),
      responses: { 202: { description: "The same answer whether or not the new address belongs to another account" } },
      async handler({ customer, body, meta }) {
        if (body.newEmail === customer.email) throw fieldError("newEmail", "This is already your email address.");
        await confirmPassword(services, meta, customer, body.currentPassword, "currentPassword");
        if (customer.hasTwoFactor) {
          if (!body.code) throw fieldError("code", "Enter the code from your authenticator app.");
          await checkTwoFactorCode(services, "customer", meta, customer, body.code);
        }
        const allowed =
          (await services.rateLimiter.allow(`change-email:customer:${customer.id}`, 5, 3600)) &&
          (await services.rateLimiter.allow(`change-email:address:${sha256(body.newEmail)}`, 5, 3600));
        if (!allowed) throw new AppError("RATE_LIMITED", "Too many links were sent. Please try again in an hour.");
        // Saved even when the address is taken, so an earlier link stops working either way and gives nothing away.
        const token = await db.$transaction(async (tx) => {
          const issued = await issueEmailChange(tx, customer.id, body.newEmail);
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "customer.email_change_requested",
            entity: { type: "customer", id: customer.publicId },
            changes: { email: { from: customer.email, to: body.newEmail } },
          });
          return issued;
        });
        services.background(() => sendEmailChange(customer.email, body.newEmail, token));
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/email/confirm",
      summary: "Confirm a new email address, end every session and log in",
      access: { kind: "public" },
      rateLimit: CODE_LIMIT,
      // The password is needed too. Otherwise a mistyped address would give the account to whoever receives the link.
      body: z.object({ token: linkToken, password: currentPassword }),
      responses: { 200: { description: "Changed and logged in", schema: z.object({ stage: z.enum(["complete", "two_factor"]) }) } },
      async handler({ body, meta, res }) {
        const link = await findEmailChange(db, body.token);
        if (!link) throw usedLink();
        const { owner, target } = link;
        await checkPassword(services, "customer", meta, { email: owner.email, password: body.password, person: owner });
        const needsCode = await hasTwoFactor(db, "customer", owner.id);
        const session = await db
          .$transaction(async (tx) => {
            await lockCustomer(tx, owner.id);
            if (!(await closeEmailChange(tx, link))) throw usedLink();
            const now = new Date();
            await tx.customer.update({ where: { id: owner.id }, data: { email: target, emailVerifiedAt: now, lastLoginAt: now } });
            // Answers to earlier messages go to the new address. An address that was never verified may be someone else's.
            if (owner.emailVerifiedAt) await tx.enquiry.updateMany({ where: { email: owner.email }, data: { email: target } });
            await revokeAllSessions(tx, "customer", owner.id);
            await writeAudit(tx, meta, {
              actor: customerActor(owner),
              action: "customer.email_changed",
              entity: { type: "customer", id: owner.publicId },
              changes: { email: { from: owner.email, to: target } },
            });
            return createSession(tx, "customer", { ownerId: owner.id, twoFactorAt: null, meta });
          })
          .catch((error: unknown) => {
            // Someone else has taken this address since the link was sent.
            throw isDuplicate(error) ? usedLink() : error;
          });
        services.background(() =>
          services.messenger.email({
            to: owner.email,
            subject: "Your Healtheasy email has changed",
            text: "Your Healtheasy account now uses a different email address, and this one can no longer log in.\n\nIf this was not you, contact us at once.",
          }),
        );
        setSessionCookies(res, services, "customer", session);
        return { stage: needsCode ? "two_factor" : "complete" };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/phone/send-code",
      summary: "Send a code to the saved phone number",
      access: { kind: "customer" },
      rateLimit: { limit: 10, windowSeconds: 900 },
      responses: { 202: { description: "The code is on its way" } },
      async handler({ customer }) {
        const row = await db.customer.findUniqueOrThrow({ where: { id: customer.id } });
        if (!row.phone) throw new AppError("CONFLICT", "Add a phone number first.");
        if (row.verifiedPhone) throw new AppError("CONFLICT", "This phone number is already verified.");
        const target = row.phone;
        // Each message costs money, and the number may belong to someone else, so both are limited.
        const allowed = (await services.rateLimiter.allow(`sms:customer:${customer.id}`, 5, 3600)) && (await services.rateLimiter.allow(`sms:phone:${target}`, 5, 3600));
        if (!allowed) throw new AppError("RATE_LIMITED", "Too many codes were sent. Please try again in an hour.");
        const code = await db.$transaction((tx) => issueCode(tx, services.keys, customer.id, "verify-phone", target));
        services.background(() => services.messenger.sms({ to: target, text: `${code} is your Healtheasy code. It works for 10 minutes. Do not share it with anyone.` }));
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/phone/verify",
      summary: "Verify the phone number with the code",
      access: { kind: "customer" },
      rateLimit: CODE_LIMIT,
      body: z.object({ code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code.") }),
      responses: { 204: { description: "Verified" } },
      async handler({ customer, body, meta }) {
        let verified: boolean;
        try {
          verified = await db.$transaction(async (tx) => {
            const target = await checkCode(tx, services.keys, customer.id, "verify-phone", body.code);
            // The number may have been changed after the code was sent.
            const saved = target && (await tx.customer.updateMany({ where: { id: customer.id, phone: target }, data: { verifiedPhone: target } })).count === 1;
            if (!saved) return false;
            await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.phone_verified", entity: { type: "customer", id: customer.publicId }, changes: { phone: target } });
            return true;
          });
        } catch (error) {
          if (isDuplicate(error)) throw new AppError("CONFLICT", "This number is already verified on another account.");
          throw error;
        }
        if (!verified) throw fieldError("code", "That code is not correct or has expired. You can ask for a new one.");
      },
    }),

    defineRoute({
      method: "get",
      path: "/v1/store/account/sessions",
      summary: "Devices that are logged in",
      access: { kind: "customer" },
      responses: { 200: { description: "Active sessions", schema: z.object({ data: z.array(sessionView) }) } },
      handler: async ({ customer }) => ({ data: await listSessions(db, "customer", customer.id, customer.session.id) }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/account/sessions",
      summary: "Log out every other device",
      access: { kind: "customer" },
      responses: { 204: { description: "Other sessions ended" } },
      handler: ({ customer, meta }) =>
        db.$transaction(async (tx) => {
          const { count } = await revokeAllSessions(tx, "customer", customer.id, customer.session.id);
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.sessions_ended", entity: { type: "customer", id: customer.publicId }, changes: { count } });
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/account/sessions/{id}",
      summary: "Log out one device",
      access: { kind: "customer" },
      params: idParams,
      responses: { 204: { description: "Session ended" } },
      handler: ({ customer, params, meta }) =>
        db.$transaction(async (tx) => {
          const ended = await tx.customerSession.updateMany({
            where: { publicId: params.id, ownerId: customer.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
          if (ended.count !== 1) throw new AppError("NOT_FOUND", "That device is already logged out.");
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.sessions_ended", entity: { type: "customer", id: customer.publicId }, changes: { count: 1 } });
        }),
    }),

    defineRoute({
      method: "post",
      path: "/v1/store/account/two-factor",
      summary: "Get a secret for an authenticator app",
      access: { kind: "customer" },
      rateLimit: CODE_LIMIT,
      body: z.object({ password: currentPassword }),
      responses: { 200: { description: "Shown once. 2FA is on only after confirmation.", schema: twoFactorSetup } },
      async handler({ customer, body, meta }) {
        await confirmPassword(services, meta, customer, body.password, "password");
        return db.$transaction((tx) => startSetup(tx, services.keys, "customer", customer.id, customer.email));
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/two-factor/confirm",
      summary: "Turn on 2FA and receive recovery codes",
      access: { kind: "customer" },
      rateLimit: CODE_LIMIT,
      body: z.object({ code: twoFactorCode }),
      responses: { 200: { description: "Recovery codes, shown once", schema: recoveryCodes } },
      async handler({ customer, body, meta, res }) {
        const result = await finishTwoFactorSetup(services, "customer", meta, customer, body.code);
        setSessionCookies(res, services, "customer", result.token);
        return result;
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/account/two-factor",
      summary: "Turn off 2FA",
      access: { kind: "customer" },
      rateLimit: CODE_LIMIT,
      body: z.object({ password: currentPassword, code: twoFactorCode }),
      responses: { 204: { description: "2FA is off" } },
      async handler({ customer, body, meta }) {
        if (!customer.hasTwoFactor) throw new AppError("CONFLICT", "Two-factor login is already off.");
        await confirmPassword(services, meta, customer, body.password, "password");
        await checkTwoFactorCode(services, "customer", meta, customer, body.code);
        await db.$transaction((tx) => turnOffTwoFactor(tx, "customer", customer, meta, customerActor(customer)));
      },
    }),

    defineRoute({
      method: "get",
      path: "/v1/store/account/addresses",
      summary: "Saved addresses",
      access: { kind: "customer" },
      responses: { 200: { description: "The default address comes first", schema: z.object({ data: z.array(addressView) }) } },
      async handler({ customer }) {
        const rows = await db.customerAddress.findMany({ where: { customerId: customer.id }, orderBy: [{ isDefault: "desc" }, { id: "desc" }] });
        return { data: rows.map(showAddress) };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/addresses",
      summary: "Save an address",
      access: { kind: "customer" },
      body: addressInput,
      responses: { 201: { description: "The saved address", schema: addressView } },
      handler: ({ customer, body, meta }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const count = await tx.customerAddress.count({ where: { customerId: customer.id } });
          if (count >= MAX_ADDRESSES) throw new AppError("CONFLICT", `You can save up to ${MAX_ADDRESSES} addresses. Remove one first.`);
          const isDefault = body.isDefault || count === 0;
          if (isDefault) await clearDefault(tx, customer.id);
          const address = await tx.customerAddress.create({ data: { ...body, isDefault, customerId: customer.id, publicId: randomUUID() } });
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.address_added", entity: { type: "address", id: address.publicId } });
          return showAddress(address);
        }),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/store/account/addresses/{id}",
      summary: "Change an address",
      access: { kind: "customer" },
      params: idParams,
      body: addressInput,
      responses: { 200: { description: "The updated address", schema: addressView } },
      handler: ({ customer, params, body, meta }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const before = await findAddress(tx, customer, params.id);
          // There is always one default, so it is changed by choosing another address.
          const isDefault = body.isDefault || before.isDefault;
          if (isDefault && !before.isDefault) await clearDefault(tx, customer.id);
          const address = await tx.customerAddress.update({ where: { id: before.id }, data: { ...body, isDefault } });
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.address_updated", entity: { type: "address", id: address.publicId } });
          return showAddress(address);
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/account/addresses/{id}",
      summary: "Remove an address",
      access: { kind: "customer" },
      params: idParams,
      responses: { 204: { description: "Removed" } },
      handler: ({ customer, params, meta }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const address = await findAddress(tx, customer, params.id);
          await tx.customerAddress.delete({ where: { id: address.id } });
          const next = address.isDefault && (await tx.customerAddress.findFirst({ where: { customerId: customer.id }, orderBy: { id: "desc" } }));
          if (next) await tx.customerAddress.update({ where: { id: next.id }, data: { isDefault: true } });
          await writeAudit(tx, meta, { actor: customerActor(customer), action: "customer.address_removed", entity: { type: "address", id: address.publicId } });
        }),
    }),
  ];
}
