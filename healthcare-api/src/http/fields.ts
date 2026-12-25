import { z } from "./openapi.js";

// Shared input and output fields, so every route validates the same things in the same way.

export const text = (max: number) => z.string().trim().min(1, "This is required.").max(max, `Use ${max} characters or fewer.`);

export const email = z.string().trim().toLowerCase().max(254).pipe(z.email("Enter a valid email address."));

/** Indian mobile numbers, stored as +91XXXXXXXXXX so duplicates can be matched. */
export const phone = z
  .string()
  .transform((value) => value.replaceAll(/[\s()-]/g, ""))
  .refine((value) => /^(?:\+?91|0)?[6-9]\d{9}$/.test(value), "Enter a 10-digit Indian mobile number.")
  .transform((value) => `+91${value.slice(-10)}`);

export const pincode = z.string().trim().regex(/^[1-9]\d{5}$/, "Enter a 6-digit PIN code.");

const password = (minimum: number) =>
  z.string().min(minimum, `Use at least ${minimum} characters.`).max(128, "Use 128 characters or fewer.");
export const staffPassword = password(12);
export const customerPassword = password(10);

/** A password being checked, not chosen, so its length rules are not repeated here. */
export const currentPassword = z.string().min(1, "Enter your password.").max(128);
export const linkToken = z.string().min(20).max(100);
export const twoFactorCode = z.string().trim().min(6, "Enter the 6-digit code.").max(20);
export const publicId = z.uuid();
export const idParams = z.object({ id: publicId });
export const dateTime = z.iso.datetime();

export const pageQuery = {
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
  q: z.string().trim().max(100).optional(),
};
export const listOf = <T extends z.ZodType>(item: T) =>
  z.object({ data: z.array(item), meta: z.object({ page: z.number(), pageSize: z.number(), total: z.number() }) });
export const pageOf = ({ page, pageSize }: { page: number; pageSize: number }) => ({ skip: (page - 1) * pageSize, take: pageSize });

export const twoFactorSetup = z.object({ secret: z.string(), uri: z.string() }).openapi("TwoFactorSetup");
export const recoveryCodes = z.object({ recoveryCodes: z.array(z.string()) }).openapi("RecoveryCodes");
export const sessionView = z
  .object({ id: publicId, device: z.string().nullable(), ip: z.string().nullable(), createdAt: dateTime, lastSeenAt: dateTime, current: z.boolean() })
  .openapi("Session");

/** A calendar date without a time. */
export const day = z.iso.date();
export const dayInput = day.transform((value) => new Date(value));
/** Amounts are whole paise, never decimals. */
export const paise = z.number().int().min(1).max(1_000_000_000);
export const optionalText = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`).transform((value) => value || null).nullable();
export const slug = z
  .string()
  .trim()
  .max(160)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use small letters, numbers and single hyphens, such as whey-protein.");
/** A place on this website, or a secure address elsewhere. Rules out script addresses. */
export const link = z
  .string()
  .trim()
  .max(300)
  .refine((value) => /^\/(?![/\\])[^\s<>"\\]*$/.test(value) || /^(?:https:\/\/|mailto:|tel:)[^\s<>"\\]+$/.test(value), "Enter a page such as /about-us, or an address that starts with https://.");

/**
 * For a named schema that may be empty. With `.nullable()`, the API contract would mark the schema
 * itself as nullable everywhere it is used.
 */
export const orNull = <T extends z.ZodType>(schema: T) => z.union([schema, z.null()]);
