import type { ClassRequirement, Prisma } from "../../generated/prisma/client.js";
import { indiaDate } from "../../lib/dates.js";

/** Details a classification may ask for. Which ones it does ask for is data (CAT-4). */
export const REQUIRABLE_FIELDS = {
  usage: "Usage directions",
  warnings: "Warnings",
  allergens: "Allergens",
  storage: "Storage directions",
  bestBefore: "Best before",
  servingSize: "Serving size",
  licenceNumber: "Licence number",
  ingredients: "Ingredients",
  nutrients: "Nutrition facts",
} as const;
export const REQUIRABLE_DOCUMENTS = {
  FSSAI_LICENCE: "FSSAI licence",
  AYUSH_LICENCE: "AYUSH licence",
  LAB_REPORT: "Lab report",
  LABEL_ARTWORK: "Label artwork",
  IMPORT_LICENCE: "Import licence",
} as const;
export type RequirableField = keyof typeof REQUIRABLE_FIELDS;
export type RequirableDocument = keyof typeof REQUIRABLE_DOCUMENTS;

export const gateInclude = {
  regulatoryClass: { include: { requirements: true } },
  compliance: true,
  nutrients: { orderBy: { position: "asc" } },
  ingredients: { orderBy: { position: "asc" } },
  documents: { orderBy: { id: "asc" } },
  brand: true,
  taxClass: true,
  categories: { include: { category: true } },
  media: { orderBy: { position: "asc" }, include: { asset: true } },
  variants: { orderBy: [{ position: "asc" }, { id: "asc" }], include: { prices: { include: { priceList: { select: { defaultFor: true } } } }, attributeValues: { include: { value: { include: { attribute: true } } } } } },
} satisfies Prisma.ProductInclude;
export type GateProduct = Prisma.ProductGetPayload<{ include: typeof gateInclude }>;

export type Missing = { key: string; label: string };

/** Everything that stops a product from being published. An empty list means it is ready. */
export function missingForPublishing(product: GateProduct, today = indiaDate()): Missing[] {
  const { compliance } = product;
  const missing: Missing[] = [];
  const need = (present: unknown, key: string, label: string) => {
    if (!present) missing.push({ key, label });
  };
  need(product.description, "description", "Description");
  need(product.categories.some(({ category }) => !category.archivedAt), "categories", "Category");
  need(!product.brand.archivedAt, "brand", "A brand that is not archived");
  need(product.media.length, "images", "At least one image");
  need(product.taxClassId, "taxClass", "HSN code and GST rate");
  need(compliance?.manufacturerName && compliance.manufacturerAddress, "manufacturer", "Manufacturer name and address");
  need(compliance?.countryOfOrigin, "countryOfOrigin", "Country of origin");
  const active = product.variants.filter(({ archivedAt }) => !archivedAt);
  need(active.length, "variants", "At least one variant");
  if (active.length) {
    need(active.some(({ prices }) => prices.some(({ priceList }) => priceList.defaultFor === "RETAIL")), "price", "A retail price");
  }
  if (compliance?.containsScheduleE1) need(false, "scheduleE1", "Products with a Schedule E(1) ingredient cannot be sold here");
  else need(compliance?.containsScheduleE1 === false, "scheduleE1", "Confirmation that no Schedule E(1) ingredient is used");

  const label = (names: Record<string, string>, key: string) => names[key] ?? key;
  for (const { kind, key } of product.regulatoryClass.requirements as ClassRequirement[]) {
    if (kind === "DOCUMENT") {
      const matching = product.documents.filter((document) => document.kind === key);
      const valid = matching.some(({ expiresOn }) => !expiresOn || expiresOn >= today);
      need(valid, key, matching.length && !valid ? `${label(REQUIRABLE_DOCUMENTS, key)} (expired)` : label(REQUIRABLE_DOCUMENTS, key));
    } else if (key === "ingredients" || key === "nutrients") need(product[key].length, key, label(REQUIRABLE_FIELDS, key));
    // A key this version does not know counts as missing, so a mistake in the data never opens the gate.
    else need(compliance?.[key as Exclude<RequirableField, "ingredients" | "nutrients">], key, label(REQUIRABLE_FIELDS, key));
  }
  return missing;
}
