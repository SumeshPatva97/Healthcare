import { optionalText, paise, publicId, slug, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";

const country = z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/, "Choose a country.").nullable();

export const complianceInput = z.object({
  usage: optionalText(5000),
  warnings: optionalText(5000),
  allergens: optionalText(500),
  storage: optionalText(500),
  bestBefore: optionalText(200),
  servingSize: optionalText(60),
  licenceNumber: optionalText(60),
  manufacturerName: optionalText(200),
  manufacturerAddress: optionalText(500),
  marketerName: optionalText(200),
  marketerAddress: optionalText(500),
  countryOfOrigin: country,
  /** True blocks the product. Empty means nobody has checked yet. */
  containsScheduleE1: z.boolean().nullable(),
});
export const nutrientsInput = z.array(z.object({ name: text(80), per100: optionalText(30), perServing: optionalText(30) })).max(60);
export const ingredientsInput = z.array(z.object({ name: text(160), quantity: optionalText(40) })).max(120);

export const productInput = z.object({
  name: text(200),
  slug: slug,
  brandId: publicId,
  classKey: z.string().max(40),
  taxClassId: publicId.nullable(),
  categoryIds: z.array(publicId).max(20),
  summary: optionalText(300),
  description: optionalText(20_000),
  searchKeywords: optionalText(500),
  /** Images in the order they are shown. */
  imageIds: z.array(publicId).max(12, "Use 12 images or fewer."),
  compliance: complianceInput,
  nutrients: nutrientsInput,
  ingredients: ingredientsInput,
});

export const sku = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{1,59}$/, "Use 2 to 60 letters, numbers, dots or hyphens.");

/** The last digit of an EAN or UPC barcode confirms the others. */
export function isValidBarcode(value: string): boolean {
  if (!/^(?:\d{8}|\d{12}|\d{13}|\d{14})$/.test(value)) return false;
  const digits = [...value].map(Number).reverse();
  const sum = digits.slice(1).reduce((total, digit, index) => total + digit * (index % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === digits[0];
}
export const barcode = z.string().trim().refine(isValidBarcode, "Check the barcode. It has 8, 12, 13 or 14 digits and one of them does not match.");

export const variantFields = z.object({
  sku,
  barcode: barcode.nullable(),
  name: text(120),
  netQuantity: text(60),
  weightGrams: z.number().int().min(1).max(100_000),
  mrpPaise: paise,
  wholesaleMinQuantity: z.number().int().min(1).max(100_000),
  wholesaleMultiple: z.number().int().min(1).max(100_000),
  lowStockLevel: z.number().int().min(0).max(1_000_000),
});
export const variantInput = variantFields
  .extend({ attributeValueIds: z.array(publicId).max(10), position: z.number().int().min(0).max(1000).default(0) })
  .refine(({ wholesaleMinQuantity, wholesaleMultiple }) => wholesaleMinQuantity % wholesaleMultiple === 0, {
    path: ["wholesaleMinQuantity"],
    message: "The smallest business order must be a multiple of the pack size.",
  });

export const toSlug = (value: string) =>
  value
    .normalize("NFKD")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/g, "-")
    .slice(0, 120)
    .replaceAll(/^-+|-+$/g, "") || "product";
