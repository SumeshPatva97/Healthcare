import { z } from "../../http/openapi.js";
import type { Transaction } from "../../lib/services.js";
import { isValidGstin } from "../organisations/gstin.js";

export const stockSettings = z
  .object({
    /** A batch stops selling when less than this share of its shelf life is left (INV-4). */
    minShelfPercent: z.number().int().min(0).max(90),
    /** A batch also stops selling when fewer days than this are left. */
    minShelfDays: z.number().int().min(0).max(365),
    nearExpiryDays: z.number().int().min(1).max(730),
    reservationMinutes: z.number().int().min(5).max(120),
  })
  .openapi("StockSettings");

/** GST state codes, from the first two digits of a GSTIN. */
export const GST_STATES = {
  "01": "Jammu and Kashmir", "02": "Himachal Pradesh", "03": "Punjab", "04": "Chandigarh", "05": "Uttarakhand", "06": "Haryana",
  "07": "Delhi", "08": "Rajasthan", "09": "Uttar Pradesh", "10": "Bihar", "11": "Sikkim", "12": "Arunachal Pradesh", "13": "Nagaland",
  "14": "Manipur", "15": "Mizoram", "16": "Tripura", "17": "Meghalaya", "18": "Assam", "19": "West Bengal", "20": "Jharkhand",
  "21": "Odisha", "22": "Chhattisgarh", "23": "Madhya Pradesh", "24": "Gujarat", "26": "Dadra and Nagar Haveli and Daman and Diu",
  "27": "Maharashtra", "29": "Karnataka", "30": "Goa", "31": "Lakshadweep", "32": "Kerala", "33": "Tamil Nadu", "34": "Puducherry",
  "35": "Andaman and Nicobar Islands", "36": "Telangana", "37": "Andhra Pradesh", "38": "Ladakh",
} as const;

export const stateCode = z.enum(Object.keys(GST_STATES) as [keyof typeof GST_STATES, ...(keyof typeof GST_STATES)[]], "Choose a state.");
const line = (max: number) => z.string().trim().max(max, `Use ${max} characters or fewer.`);

export const businessSettings = z
  .object({
    /** The state goods are sent from. It decides between CGST with SGST, and IGST. Empty until the owner sets it. */
    dispatchState: stateCode.nullable(),
    /** Printed on every invoice. Nothing can be dispatched while one of the first three is empty. */
    legalName: line(200),
    gstin: z.string().trim().toUpperCase().refine((value) => !value || isValidGstin(value), "Enter a valid 15-character GSTIN."),
    address: line(400),
    email: line(254).refine((value) => !value || z.email().safeParse(value).success, "Enter a valid email address."),
    phone: line(20),
    fssaiLicence: line(20),
    /** Where businesses send bank transfers. */
    bankAccountName: line(200),
    bankAccountNumber: line(30),
    bankIfsc: line(11),
    bankName: line(120),
    /** Name and contact of the person responsible for complaints, shown in the store. */
    grievanceOfficer: line(300),
  })
  .refine(({ gstin, dispatchState }) => !gstin || !dispatchState || gstin.startsWith(dispatchState), { path: ["gstin"], message: "The first two digits must match the state goods are sent from." })
  .openapi("BusinessSettings");

const amount = z.number().int().min(0).max(1_000_000_000);
export const checkoutSettings = z
  .object({
    /** Retail delivery charge with GST, and the order value from which it is free (D-035). */
    retailShippingPaise: amount,
    freeShippingFromPaise: amount,
    /** Business delivery without GST: the first kilogram, and each one after it. */
    businessShippingBasePaise: amount,
    businessShippingPerKgPaise: amount,
    codEnabled: z.boolean(),
    codLimitPaise: amount,
    /** A business order above this value, without GST, needs a quote (D-023). */
    quoteAbovePaise: amount,
    /** How long stock is held for a bank transfer. */
    bankTransferDays: z.number().int().min(1).max(15),
    returnDays: z.number().int().min(1).max(90),
    /** A refund above this needs a second person (A-012). */
    refundApprovalPaise: amount,
  })
  .openapi("CheckoutSettings");

export const leadSettings = z
  .object({
    /** Also makes a lead of everyone who confirms the newsletter. */
    fromNewsletter: z.boolean(),
  })
  .openapi("LeadSettings");

export const SETTINGS = { stock: stockSettings, business: businessSettings, checkout: checkoutSettings, leads: leadSettings };
export type SettingKey = keyof typeof SETTINGS;

export async function readSetting<K extends SettingKey>(tx: Transaction, key: K): Promise<z.output<(typeof SETTINGS)[K]>> {
  const row = await tx.setting.findUniqueOrThrow({ where: { key } });
  return SETTINGS[key].parse(row.value) as z.output<(typeof SETTINGS)[K]>;
}
