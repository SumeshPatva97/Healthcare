import { parse as parseCsv } from "csv-parse/sync";
import { strFromU8, unzipSync, zipSync } from "fflate";
import readXlsxFile from "read-excel-file/node";
import { fieldError } from "../customers/helpers.js";

export const MAX_ROWS = 500;
const MAX_UNPACKED = 30 * 1024 * 1024;
const MAX_SHEET_ROWS = 10_000;
const MAX_CELLS_IN_ROW = 700;

export const COLUMNS = {
  product: "Product name",
  brand: "Brand",
  classification: "Classification",
  hsn: "HSN code",
  categories: "Categories",
  summary: "Short description",
  description: "Description",
  keywords: "Search keywords",
  usage: "Usage",
  warnings: "Warnings",
  allergens: "Allergens",
  storage: "Storage",
  bestBefore: "Best before",
  servingSize: "Serving size",
  licence: "Licence number",
  manufacturer: "Manufacturer name",
  manufacturerAddress: "Manufacturer address",
  marketer: "Marketer name",
  marketerAddress: "Marketer address",
  country: "Country of origin",
  scheduleE1: "Contains Schedule E(1) ingredient",
  ingredients: "Ingredients",
  nutrients: "Nutrients",
  variant: "Variant name",
  sku: "SKU",
  barcode: "Barcode",
  netQuantity: "Net quantity",
  weight: "Weight in grams",
  mrp: "MRP",
  retailPrice: "Retail price",
  wholesalePrice: "Wholesale price",
  wholesaleMin: "Wholesale minimum",
  wholesaleMultiple: "Wholesale multiple",
} as const;
export type Column = keyof typeof COLUMNS;
export type RawRow = { line: number; values: Partial<Record<Column, string>> };

const REQUIRED: Column[] = ["product", "brand", "classification", "variant", "sku", "netQuantity", "weight", "mrp"];
const key = (value: unknown) => String(value ?? "").trim().toLowerCase();
const isZip = (data: Buffer) => data.subarray(0, 4).equals(Buffer.from([0x50, 0x4b, 0x03, 0x04]));

/** An Excel file is a zip. It is unpacked here, because the reader does not stop at the size that the file claims. */
function unpack(data: Buffer): Buffer {
  let total = 0;
  const files = unzipSync(data, {
    filter: ({ name, originalSize }) => {
      total += originalSize;
      if (total > MAX_UNPACKED) throw fieldError("file", "This Excel file is too large. Split it into smaller files.");
      return /\.(xml|rels)$/i.test(name);
    },
  });
  for (const content of Object.values(files)) assertReasonableSheet(strFromU8(content));
  return Buffer.from(zipSync(files, { level: 0 }));
}

/** The reader fills every place up to the furthest cell, so one stray cell could use all the memory. */
function assertReasonableSheet(xml: string) {
  if (!xml.includes("sheetData")) return;
  const rows = xml.split(/<(?:[^\s<>/]+:)?row\b/);
  const far = [...xml.matchAll(/\sr\s*=\s*["']([^"']*)/g)].some(([, place]) => !/^[A-Z]{0,2}\d{1,4}$/.test(place!));
  const wide = rows.some((row) => (row.match(/<(?:[^\s<>/]+:)?c\b/g)?.length ?? 0) > MAX_CELLS_IN_ROW);
  if (far || wide || rows.length > MAX_SHEET_ROWS) {
    throw fieldError("file", "This Excel file has cells far outside the table. Copy only the table into a new file and try again.");
  }
}

async function readCells(data: Buffer): Promise<unknown[][]> {
  try {
    if (isZip(data)) {
      return (await readXlsxFile(unpack(data)))[0]?.data ?? [];
    }
    const text = new TextDecoder("utf-8", { fatal: true }).decode(data);
    return parseCsv(text, { bom: true, relax_column_count: true, skip_empty_lines: false, max_record_size: 100_000 }) as string[][];
  } catch (error) {
    if (error instanceof Error && error.name === "AppError") throw error;
    throw fieldError("file", "This file could not be read. Save it as Excel (.xlsx) or CSV UTF-8 and try again.");
  }
}

/** Reads the first sheet of an Excel file, or a CSV file, into named text values. */
export async function readImportFile(data: Buffer): Promise<RawRow[]> {
  const [header = [], ...rows] = await readCells(data);
  const places = new Map(header.map((name, index) => [key(name), index]));
  const absent = REQUIRED.filter((column) => !places.has(key(COLUMNS[column])));
  if (absent.length) throw fieldError("file", `These columns are missing: ${absent.map((column) => COLUMNS[column]).join(", ")}.`);
  const names = new Set(Object.values(COLUMNS).map(key));
  const unknown = [...places.keys()].filter((name) => name && !names.has(name));
  if (unknown.length) throw fieldError("file", `These columns are not known: ${unknown.slice(0, 5).join(", ")}.`);

  const result: RawRow[] = [];
  rows.forEach((cells, index) => {
    const values: RawRow["values"] = {};
    for (const [column, name] of Object.entries(COLUMNS)) {
      const place = places.get(key(name));
      const value = place === undefined ? "" : String(cells[place] ?? "").trim();
      if (value) values[column as Column] = value;
    }
    // The header is line 1.
    if (Object.keys(values).length) result.push({ line: index + 2, values });
  });
  if (!result.length) throw fieldError("file", "This file has no products.");
  if (result.length > MAX_ROWS) throw fieldError("file", `Use ${MAX_ROWS} rows or fewer in one file.`);
  return result;
}

const quote = (value: string) => (/[",\n]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value);

export const importTemplate = (): string => {
  const example: Partial<Record<Column, string>> = {
    product: "Example Protein (delete this row)", brand: "Your brand", classification: "Supplement", categories: "Proteins", country: "IN", scheduleE1: "No",
    ingredients: "Whey protein concentrate: 80 g; Cocoa powder", nutrients: "Energy | 380 kcal | 114 kcal; Protein | 75 g | 22 g",
    variant: "1 kg, Chocolate", sku: "EXAMPLE-1KG", netQuantity: "1 kg", weight: "1200", mrp: "2499", retailPrice: "1999",
  };
  const columns = Object.keys(COLUMNS) as Column[];
  // The first character tells Excel that the file is UTF-8.
  return `\uFEFF${columns.map((column) => quote(COLUMNS[column])).join(",")}\r\n${columns.map((column) => quote(example[column] ?? "")).join(",")}\r\n`;
};
