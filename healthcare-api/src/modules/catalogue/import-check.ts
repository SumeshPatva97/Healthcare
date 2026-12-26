import type { z } from "zod";
import type { Transaction } from "../../lib/services.js";
import { complianceInput, ingredientsInput, nutrientsInput, productInput, variantFields } from "./product-input.js";
import { COLUMNS, type Column, type RawRow } from "./import-file.js";

export type RowError = { column: string; message: string };
export type CheckedRow = RawRow & { errors: RowError[]; willImport: boolean };
export type ImportProduct = {
  details: { name: string; summary: string | null; description: string | null; searchKeywords: string | null; brandId: bigint; brandName: string; classId: bigint; taxClassId: bigint | null };
  categoryIds: bigint[];
  compliance: z.output<typeof complianceInput>;
  nutrients: z.output<typeof nutrientsInput>;
  ingredients: z.output<typeof ingredientsInput>;
  variants: { data: z.output<typeof variantFields>; retailPaise: number | null; wholesalePaise: number | null }[];
};

const PRODUCT_COLUMNS: Column[] = (Object.keys(COLUMNS) as Column[]).slice(0, Object.keys(COLUMNS).indexOf("variant"));
const fold = (value: string | undefined) => (value ?? "").trim().toLowerCase();

/** "1,299.50" becomes 129950. Works on the text, so no rounding error can appear. */
export function rupeesToPaise(value: string): number | null {
  const [, rupees, paise = ""] = /^(?:₹|rs\.?\s*)?([\d,]+)(?:\.(\d{1,2}))?$/i.exec(value.trim()) ?? [];
  if (!rupees) return null;
  const amount = Number(rupees.replaceAll(",", "")) * 100 + Number(paise.padEnd(2, "0"));
  return amount > 0 && amount <= 1_000_000_000 ? amount : null;
}

const list = (value: string | undefined) => (value ?? "").split(";").map((item) => item.trim()).filter(Boolean);
export const parseIngredients = (value: string | undefined) =>
  list(value).map((item) => {
    const at = item.lastIndexOf(":");
    return at > 0 ? { name: item.slice(0, at).trim(), quantity: item.slice(at + 1).trim() } : { name: item, quantity: null };
  });
export const parseNutrients = (value: string | undefined) =>
  list(value).map((item) => {
    const [name = "", per100 = "", perServing = ""] = item.split("|").map((part) => part.trim());
    return { name, per100, perServing };
  });

/** Checks every row against the catalogue as it is now. Used for the preview, and again just before applying. */
export async function checkImport(tx: Transaction, rows: RawRow[], { canSetPrices }: { canSetPrices: boolean }) {
  const [brands, classes, taxClasses, categories] = await Promise.all([
    tx.brand.findMany({ where: { archivedAt: null } }),
    tx.regulatoryClass.findMany(),
    tx.taxClass.findMany(),
    tx.category.findMany({ where: { archivedAt: null } }),
  ]);
  const checked: CheckedRow[] = rows.map(({ line, values }) => ({ line, values, errors: [], willImport: false }));
  const skus = checked.map(({ values }) => values.sku?.toUpperCase()).filter((value) => value !== undefined);
  const codes = checked.map(({ values }) => values.barcode).filter((value) => value !== undefined);
  const [usedSkus, usedCodes, sameNames] = await Promise.all([
    tx.productVariant.findMany({ where: { sku: { in: skus } }, select: { sku: true } }),
    tx.productVariant.findMany({ where: { barcode: { in: codes } }, select: { barcode: true } }),
    tx.product.findMany({ where: { name: { in: checked.map(({ values }) => values.product ?? "") } }, select: { name: true, brandName: true } }),
  ]);
  const takenSkus = new Set(usedSkus.map(({ sku }) => sku.toUpperCase()));
  const takenCodes = new Set(usedCodes.map((row) => row.barcode));
  const takenNames = new Set(sameNames.map((row) => `${fold(row.name)}\n${fold(row.brandName)}`));

  const byId = new Map(categories.map((row) => [row.id, row]));
  const findCategory = (path: string) => {
    const parts = path.split(">").map(fold);
    const matches = categories.filter((category) => {
      let current: typeof category | undefined = category;
      for (const part of [...parts].reverse()) {
        if (!current || fold(current.name) !== part) return false;
        current = current.parentId === null ? undefined : byId.get(current.parentId);
      }
      return true;
    });
    return matches.length === 1 ? matches[0]! : matches.length;
  };

  const groups = new Map<string, CheckedRow[]>();
  for (const row of checked) {
    const name = `${fold(row.values.product)}\n${fold(row.values.brand)}`;
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }

  const products: ImportProduct[] = [];
  for (const [name, group] of groups) {
    const [first] = group as [CheckedRow];
    const problem = (row: CheckedRow, column: Column, message: string) => void row.errors.push({ column: COLUMNS[column], message });
    /** Applies the same rules as the product form and reports each problem beside its column. */
    const check = <S extends z.ZodType>(row: CheckedRow, schema: S, value: unknown, column: Column | ((path: string) => Column)): z.output<S> | undefined => {
      const result = schema.safeParse(value);
      if (result.success) return result.data;
      for (const issue of result.error.issues) problem(row, typeof column === "function" ? column(String(issue.path[0])) : column, issue.message);
      return undefined;
    };
    const { values } = first;

    for (const row of group.slice(1)) {
      for (const column of PRODUCT_COLUMNS) {
        if (row.values[column] && row.values[column] !== values[column]) problem(row, column, `This differs from line ${first.line}, which has the same product.`);
      }
    }
    if (takenNames.has(name)) problem(first, "product", "This product is already in the catalogue.");
    const productName = check(first, productInput.shape.name, values.product ?? "", "product");
    const brand = brands.find((row) => fold(row.name) === fold(values.brand));
    if (!brand) problem(first, "brand", "Add this brand first.");
    const regulatoryClass = classes.find((row) => [fold(row.name), row.key].includes(fold(values.classification)));
    if (!regulatoryClass) problem(first, "classification", `Use one of: ${classes.map((row) => row.name).join(", ")}.`);
    const taxClass = values.hsn ? taxClasses.find((row) => row.hsnCode === values.hsn) : null;
    if (taxClass === undefined) problem(first, "hsn", "Add this HSN code under tax rates first.");
    const categoryIds = list(values.categories).flatMap((path) => {
      const category = findCategory(path);
      if (typeof category === "object") return [category.id];
      problem(first, "categories", category === 0 ? `Add the category "${path}" first.` : `More than one category is called "${path}". Write it as Parent > Name.`);
      return [];
    });
    const e1 = { yes: true, no: false, "": null }[fold(values.scheduleE1)];
    if (e1 === undefined) problem(first, "scheduleE1", "Write Yes or No.");

    const summary = check(first, productInput.shape.summary, values.summary ?? null, "summary");
    const description = check(first, productInput.shape.description, values.description ?? null, "description");
    const searchKeywords = check(first, productInput.shape.searchKeywords, values.keywords ?? null, "keywords");
    const complianceColumns: Record<string, Column> = {
      licenceNumber: "licence", manufacturerName: "manufacturer", marketerName: "marketer", countryOfOrigin: "country", containsScheduleE1: "scheduleE1",
    };
    const compliance = check(
      first,
      complianceInput,
      {
        usage: values.usage ?? null, warnings: values.warnings ?? null, allergens: values.allergens ?? null, storage: values.storage ?? null,
        bestBefore: values.bestBefore ?? null, servingSize: values.servingSize ?? null, licenceNumber: values.licence ?? null,
        manufacturerName: values.manufacturer ?? null, manufacturerAddress: values.manufacturerAddress ?? null, marketerName: values.marketer ?? null,
        marketerAddress: values.marketerAddress ?? null, countryOfOrigin: values.country ?? null, containsScheduleE1: e1 ?? null,
      },
      (path) => complianceColumns[path] ?? (path as Column),
    );
    const ingredients = check(first, ingredientsInput, parseIngredients(values.ingredients), "ingredients");
    const nutrients = check(first, nutrientsInput, parseNutrients(values.nutrients), "nutrients");

    const variants: ImportProduct["variants"] = [];
    for (const row of group) {
      const cell = row.values;
      const whole = (column: Column, fallback: number | undefined) => {
        const text = cell[column];
        if (text === undefined && fallback !== undefined) return fallback;
        return /^\d+$/.test(text ?? "") ? Number(text) : NaN;
      };
      const money = (column: Column) => {
        const text = cell[column];
        if (!text) return null;
        const amount = rupeesToPaise(text);
        if (amount === null) problem(row, column, "Write an amount in rupees, such as 499 or 499.50.");
        return amount;
      };
      const mrpPaise = money("mrp");
      if (!cell.mrp) problem(row, "mrp", "This is required.");
      const [retailPaise, wholesalePaise] = [money("retailPrice"), money("wholesalePrice")];
      if (!canSetPrices && (cell.retailPrice || cell.wholesalePrice)) problem(row, cell.retailPrice ? "retailPrice" : "wholesalePrice", "You cannot set prices. Leave this column empty.");
      if (retailPaise && mrpPaise && retailPaise > mrpPaise) problem(row, "retailPrice", "The price cannot be above the MRP.");
      const variantColumns: Record<string, Column> = {
        name: "variant", weightGrams: "weight", wholesaleMinQuantity: "wholesaleMin", mrpPaise: "mrp",
      };
      const data = check(
        row,
        variantFields,
        {
          sku: cell.sku ?? "", barcode: cell.barcode ?? null, name: cell.variant ?? "", netQuantity: cell.netQuantity ?? "", weightGrams: whole("weight", undefined),
          // A wrong MRP was already reported above.
          mrpPaise: mrpPaise ?? 1, wholesaleMinQuantity: whole("wholesaleMin", 1), wholesaleMultiple: whole("wholesaleMultiple", 1), lowStockLevel: 10,
        },
        (path) => variantColumns[path] ?? (path as Column),
      );
      if (!data) continue;
      if (data.wholesaleMinQuantity % data.wholesaleMultiple !== 0) problem(row, "wholesaleMin", "This must be a multiple of the pack size.");
      // Added as they are seen, so repeats inside the file are found too.
      if (takenSkus.has(data.sku)) problem(row, "sku", "This SKU is already used.");
      takenSkus.add(data.sku);
      if (data.barcode && takenCodes.has(data.barcode)) problem(row, "barcode", "This barcode is already used.");
      if (data.barcode) takenCodes.add(data.barcode);
      variants.push({ data, retailPaise, wholesalePaise });
    }

    // A product is imported whole or not at all, so a mistake never leaves half of it in the catalogue.
    if (group.some(({ errors }) => errors.length)) continue;
    for (const row of group) row.willImport = true;
    products.push({
      details: {
        name: productName!, summary: summary!, description: description!, searchKeywords: searchKeywords!,
        brandId: brand!.id, brandName: brand!.name, classId: regulatoryClass!.id, taxClassId: taxClass?.id ?? null,
      },
      categoryIds: [...new Set(categoryIds)],
      compliance: compliance!,
      ingredients: ingredients!,
      nutrients: nutrients!,
      variants,
    });
  }
  return { rows: checked, products, errorCount: checked.filter(({ errors }) => errors.length).length };
}
