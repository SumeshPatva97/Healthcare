import { strFromU8, strToU8, unzipSync, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { link } from "../../src/http/fields.js";
import { addDays, indiaDate, toDay } from "../../src/lib/dates.js";
import { toXlsx } from "../../src/lib/spreadsheet.js";
import { parseIngredients, parseNutrients, rupeesToPaise } from "../../src/modules/catalogue/import-check.js";
import { importTemplate, readImportFile } from "../../src/modules/catalogue/import-file.js";
import { isValidBarcode, toSlug } from "../../src/modules/catalogue/product-input.js";
import { searchTerms } from "../../src/modules/catalogue/store-routes.js";
import { blocksInput } from "../../src/modules/cms/blocks.js";
import { couponSaving } from "../../src/modules/pricing/coupons.js";
import { applyDiscount, quantityProblem, rateOn, withoutTax } from "../../src/modules/pricing/prices.js";
import { createShelfRules, sellUntil } from "../../src/modules/stock/shelf-life.js";

const date = (value: string) => new Date(value);

describe("shelf life", () => {
  it.each([
    // [made, expires, percent, days, last selling day]
    ["2026-01-01", "2027-01-01", 30, 60, "2026-09-13"], // 110 days kept
    ["2026-01-01", "2026-04-11", 30, 60, "2026-02-10"], // 60 days is stricter than 30 of 100
    ["2026-01-01", "2026-04-11", 0, 0, "2026-04-11"],
  ])("made %s, expires %s, %i%% or %i days: sells until %s", (made, expires, percent, days, expected) => {
    expect(toDay(sellUntil(date(made), date(expires), { percent, days }))).toBe(expected);
  });

  it("uses the parent's limits, and the strictest of several categories", () => {
    const row = (id: bigint, parentId: bigint | null, minShelfPercent: number | null, minShelfDays: number | null) => ({ id, parentId, minShelfPercent, minShelfDays });
    const rules = createShelfRules([row(1n, null, 10, 20), row(2n, 1n, null, null), row(3n, null, null, 45), row(4n, null, null, null)], { percent: 30, days: 60 });
    expect(rules([2n])).toEqual({ percent: 10, days: 20 });
    expect(rules([2n, 3n])).toEqual({ percent: 10, days: 45 });
    expect(rules([4n])).toEqual({ percent: 30, days: 60 });
    expect(rules([])).toEqual({ percent: 30, days: 60 });
  });

  it("uses the date in India", () => {
    expect(toDay(indiaDate(new Date("2026-03-31T18:29:59Z")))).toBe("2026-03-31");
    expect(toDay(indiaDate(new Date("2026-03-31T18:30:00Z")))).toBe("2026-04-01");
    expect(toDay(addDays(date("2028-02-28"), 1))).toBe("2028-02-29");
  });
});

describe("prices", () => {
  it("works in whole paise", () => {
    expect(withoutTax(118_00, 1800)).toBe(100_00);
    expect(withoutTax(99_99, 500)).toBe(95_23);
    expect(applyDiscount(99_99, { kind: "PERCENT", value: 1250 })).toBe(87_50);
    expect(applyDiscount(10_00, { kind: "AMOUNT", value: 50_00 })).toBe(1);
    expect(couponSaving({ kind: "PERCENT", value: 1000, maxDiscountPaise: 50_00 }, 1000_00)).toBe(50_00);
  });
  it("explains why a quantity cannot be ordered", () => {
    const price = { mrpPaise: 1, taxIncluded: false, taxRateBasisPoints: 0, breaks: [], minQuantity: 12, multiple: 6 };
    expect([6, 12, 15, 18].map((quantity) => quantityProblem(price, quantity)?.slice(0, 12) ?? null)).toEqual(["The smallest", null, "This product", null]);
  });
  it("finds the tax rate of a day", () => {
    const rates = [{ rateBasisPoints: 1800, startsOn: date("2020-01-01"), endsOn: date("2026-03-31") }, { rateBasisPoints: 500, startsOn: date("2026-04-01"), endsOn: null }];
    expect(["2019-12-31", "2026-03-31", "2026-04-01"].map((day) => rateOn(rates, date(day)))).toEqual([null, 1800, 500]);
  });
});

describe("catalogue text", () => {
  it.each([["499", 499_00], ["1,299.50", 1299_50], ["₹ 5", null], ["₹5.5", 5_50], ["0", null], ["4.999", null], ["-5", null], ["1e3", null]])("reads the amount %s", (value, expected) => {
    expect(rupeesToPaise(value)).toBe(expected);
  });
  it("checks barcodes by their last digit", () => {
    expect(["4006381333931", "96385074", "036000291452", "4006381333932", "123", "abcdefgh"].map(isValidBarcode)).toEqual([true, true, true, false, false, false]);
  });
  it("makes web addresses and search terms", () => {
    expect([toSlug("Ashwagandha — 60 Caps!"), toSlug("अश्वगंधा")]).toEqual(["ashwagandha-60-caps", "product"]);
    expect(searchTerms('whey +"protein* (the) kg')).toBe("+whey* +protein*");
  });
  it("splits ingredients and nutrients", () => {
    expect(parseIngredients("Whey: 80 g; Cocoa")).toEqual([{ name: "Whey", quantity: "80 g" }, { name: "Cocoa", quantity: null }]);
    expect(parseNutrients("Energy | 380 kcal | 114 kcal; Fat")).toEqual([{ name: "Energy", per100: "380 kcal", perServing: "114 kcal" }, { name: "Fat", per100: "", perServing: "" }]);
  });
  it("reads its own template", async () => {
    const [row] = await readImportFile(Buffer.from(importTemplate()));
    expect(row).toMatchObject({ line: 2, values: { sku: "EXAMPLE-1KG", mrp: "2499", nutrients: expect.stringContaining("Protein") } });
  });
});

describe("Excel import", () => {
  const values: Record<string, string> = { "Product name": "Whey", Brand: "Own", Classification: "Supplement", "Variant name": "1 kg", SKU: "WHEY-1", "Net quantity": "1 kg", "Weight in grams": "1200", MRP: "2499" };
  const workbook = toXlsx([{ title: "Products", columns: Object.keys(values).map((label) => ({ label, type: "text" as const })), rows: [Object.values(values)] }]);
  const withRows = (rows: string) => {
    const files = unzipSync(workbook);
    const path = "xl/worksheets/sheet1.xml";
    return Buffer.from(zipSync({ ...files, [path]: strToU8(strFromU8(files[path]!).replace("</sheetData>", `${rows}</sheetData>`)) }));
  };
  const problem = (file: Buffer) => readImportFile(file).then(() => null, (error: { fields?: { message: string }[] }) => error.fields?.[0]?.message);

  it("reads an ordinary workbook", async () => {
    expect(await readImportFile(workbook)).toEqual([{ line: 2, values: expect.objectContaining({ sku: "WHEY-1", mrp: "2499" }) }]);
  });
  it.each([
    ["a cell far to the right", '<row r="900"><c r="ABC900"><v>1</v></c></row>'],
    ["a cell far down", '<row r="60000"><c r="A60000"><v>1</v></c></row>'],
    ["a hidden address", '<row r="900"><c r="&#65;BC900"><v>1</v></c></row>'],
    ["a very wide row without addresses", `<row>${"<c/>".repeat(5000)}<c><v>1</v></c></row>`],
    ["very many rows without addresses", "<row><c><v>1</v></c></row>".repeat(20_000)],
  ])("refuses %s, which would fill the memory", async (_, rows) => {
    expect(await problem(withRows(rows))).toContain("outside the table");
  });
  it("does not believe a size that the file itself claims", async () => {
    const file = withRows(`<row><c><v>${"1".repeat(31 * 1024 * 1024)}</v></c></row>`);
    expect(await problem(file)).toContain("too large");
    // The size is written in the list at the end of the zip, 24 bytes after the start of each entry.
    for (let at = file.indexOf("PK\x01\x02", 0, "latin1"); at >= 0; at = file.indexOf("PK\x01\x02", at + 4, "latin1")) {
      if (file.readUInt32LE(at + 24) > 1024 * 1024) file.writeUInt32LE(1000, at + 24);
    }
    expect(await problem(file)).toContain("could not be read");
  });
});

describe("content safety", () => {
  it.each([["/about-us", true], ["https://example.com/a", true], ["mailto:a@b.in", true], ["javascript:alert(1)", false], ["//evil.example", false], ["/\\evil.example", false], ["http://plain.example", false], ["data:text/html,x", false], [" JavaScript:x", false]])(
    "link %s: %s",
    (value, ok) => expect(link.safeParse(value).success).toBe(ok),
  );
  it("has no block that accepts HTML", () => {
    expect(blocksInput.safeParse([{ type: "html", html: "<b>x</b>" }]).success).toBe(false);
    expect(blocksInput.safeParse([{ type: "text", text: "[x](javascript:1)" }]).success).toBe(false);
    expect(blocksInput.safeParse([{ type: "text", text: "**Bold** and [more](/faqs)" }]).success).toBe(true);
  });
});
