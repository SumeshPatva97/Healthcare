import { z } from "../../http/openapi.js";
import type { Transaction } from "../../lib/services.js";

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

export const businessSettings = z
  .object({
    /** The state goods are sent from. It decides between CGST with SGST, and IGST. Empty until the owner sets it. */
    dispatchState: z.enum(Object.keys(GST_STATES) as [keyof typeof GST_STATES, ...(keyof typeof GST_STATES)[]]).nullable(),
  })
  .openapi("BusinessSettings");

export const SETTINGS = { stock: stockSettings, business: businessSettings };
export type SettingKey = keyof typeof SETTINGS;

export async function readSetting<K extends SettingKey>(tx: Transaction, key: K): Promise<z.output<(typeof SETTINGS)[K]>> {
  const row = await tx.setting.findUniqueOrThrow({ where: { key } });
  return SETTINGS[key].parse(row.value) as z.output<(typeof SETTINGS)[K]>;
}
