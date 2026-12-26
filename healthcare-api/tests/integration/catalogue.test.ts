import { randomUUID } from "node:crypto";
import { strToU8, zipSync } from "fflate";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { COLUMNS, type Column } from "../../src/modules/catalogue/import-file.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
let admin: Staff;
let editor: Staff;
beforeAll(async () => {
  admin = await h.createStaff({ role: "admin" });
  editor = await h.createStaff({ role: "staff", modules: ["products"] });
});
const PNG = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
const upload = (client: Staff["client"], path: string, data: Buffer) => client.send("post", path, data, { "Content-Type": "application/octet-stream" });

/** Turns what the API shows back into what it accepts. */
type Id = { id: string };
type Product = {
  version: number; name: string; slug: string; brand: Id; classification: { key: string }; taxClass: Id | null; categories: Id[]; images: Id[];
  summary: string | null; description: string | null; searchKeywords: string | null; compliance: object; nutrients: object[]; ingredients: object[];
};
const asInput = (product: Product) => ({
  version: product.version, name: product.name, slug: product.slug, brandId: product.brand.id, classKey: product.classification.key, taxClassId: product.taxClass?.id ?? null,
  categoryIds: product.categories.map(({ id }) => id), imageIds: product.images.map(({ id }) => id), summary: product.summary, description: product.description,
  searchKeywords: product.searchKeywords, compliance: product.compliance, nutrients: product.nutrients, ingredients: product.ingredients,
});

describe("publishing", () => {
  it("takes a draft to the store only when everything is there and someone approves it", async () => {
    const ready = await h.createProduct();
    const start = await editor.client.post("/v1/admin/products", { name: "Whey Protein", brandId: ready.brand.publicId, classKey: "supplement" });
    expect(start.status).toBe(201);
    const path = `/v1/admin/products/${start.body.id}`;
    const refused = await editor.client.post(`${path}/submit`, { version: start.body.version });
    expect([refused.status, refused.body.error.message]).toEqual([409, expect.stringContaining("Lab report")]);

    const compliance = {
      usage: "One scoop a day.", warnings: "Not for children.", allergens: "Milk", storage: "Keep dry.", bestBefore: "18 months", servingSize: "30 g", licenceNumber: "10012345678901",
      manufacturerName: "Maker", manufacturerAddress: "Pune", marketerName: null, marketerAddress: null, countryOfOrigin: "IN", containsScheduleE1: null,
    };
    let product = (await editor.client.put(path, {
      ...asInput(start.body), taxClassId: ready.taxClass.publicId, categoryIds: [ready.category.publicId], description: "Protein powder.", compliance,
      nutrients: [{ name: "Protein", per100: "75 g", perServing: "22 g" }], ingredients: [{ name: "Whey", quantity: "80 g" }],
    })).body;
    product = (await editor.client.post(`${path}/variants`, {
      sku: `whey-${randomUUID().slice(0, 6)}`, barcode: null, name: "1 kg", netQuantity: "1 kg", weightGrams: 1100, mrpPaise: 2499_00, wholesaleMinQuantity: 1, wholesaleMultiple: 1, lowStockLevel: 5, attributeValueIds: [],
    })).body;
    expect((await upload(editor.client, `${path}/images?fileName=front.png&alt=Front`, PNG)).status).toBe(201);
    for (const kind of ["FSSAI_LICENCE", "LAB_REPORT", "LABEL_ARTWORK"]) {
      const expiresOn = kind === "FSSAI_LICENCE" ? "&expiresOn=2020-01-01" : "";
      expect((await upload(editor.client, `${path}/documents?kind=${kind}&fileName=a.pdf${expiresOn}`, Buffer.from("%PDF-1.7"))).status).toBe(201);
    }
    product = (await editor.client.get(path)).body;
    expect(product.missing.map(({ key }: { key: string }) => key)).toEqual(["price", "scheduleE1", "FSSAI_LICENCE"]);

    const retail = await db.priceList.findUniqueOrThrow({ where: { defaultFor: "RETAIL" } });
    await admin.client.put(`/v1/admin/price-lists/${retail.publicId}/prices/${product.variants[0].id}`, { breaks: [{ minQuantity: 1, pricePaise: 1999_00 }] });
    await upload(editor.client, `${path}/documents?kind=FSSAI_LICENCE&fileName=new.pdf&expiresOn=2090-01-01`, Buffer.from("%PDF-1.7"));

    // A Schedule E(1) ingredient blocks the product whatever else is there.
    product = (await editor.client.get(path)).body;
    product = (await editor.client.put(path, { ...asInput(product), compliance: { ...compliance, containsScheduleE1: true } })).body;
    expect((await editor.client.post(`${path}/submit`, { version: product.version })).body.error.message).toContain("Schedule E(1)");
    product = (await editor.client.put(path, { ...asInput(product), compliance: { ...compliance, containsScheduleE1: false } })).body;
    product = (await editor.client.post(`${path}/submit`, { version: product.version })).body;
    expect(product.status).toBe("IN_REVIEW");

    expect((await h.client("customer").get(`/v1/store/products/${product.slug}`)).status).toBe(404);
    expect((await editor.client.post(`${path}/approve`, { version: product.version })).status).toBe(403);
    expect((await admin.client.post(`${path}/approve`, { version: product.version - 1 })).status).toBe(409);
    product = (await admin.client.post(`${path}/approve`, { version: product.version })).body;
    expect(product.history.map(({ decision }: { decision: string }) => decision)).toEqual(["APPROVED", "SUBMITTED"]);

    const seen = await h.client("customer").get(`/v1/store/products/${product.slug}`);
    expect(seen.body).toMatchObject({ name: "Whey Protein", variants: [{ price: { pricePaise: 1999_00, taxIncluded: true }, availability: "OUT_OF_STOCK" }] });
    expect(JSON.stringify(seen.body)).not.toMatch(/version|missing|searchKeywords|documents/);
  });

  it("keeps a published product complete, and limits changes to people who can approve", async () => {
    const { publicId } = await h.createProduct({ status: "PUBLISHED" });
    const path = `/v1/admin/products/${publicId}`;
    const product = (await admin.client.get(path)).body;
    expect((await editor.client.put(path, asInput(product))).status).toBe(403);
    expect((await admin.client.put(path, { ...asInput(product), imageIds: [] })).body.error.message).toContain("At least one image");
    expect((await admin.client.get(path)).body.images).toHaveLength(1);
    expect((await admin.client.put(path, { ...asInput(product), summary: "New text" })).body).toMatchObject({ status: "PUBLISHED", summary: "New text" });
    // Based on the version before the last change.
    expect((await admin.client.put(path, asInput(product))).status).toBe(409);
  });

  it("removes an archived product from the store and keeps its record", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    const path = `/v1/admin/products/${product.publicId}`;
    expect((await admin.client.post(`${path}/archive`, { version: 1 })).body.status).toBe("ARCHIVED");
    expect((await h.client("customer").get(`/v1/store/products/${product.slug}`)).status).toBe(404);
    expect((await admin.client.get("/v1/admin/products?pageSize=100")).body.data.map(({ id }: { id: string }) => id)).not.toContain(product.publicId);
    expect((await admin.client.post(`${path}/restore`, { version: 2 })).body.status).toBe("DRAFT");
  });

  it("keeps SKU and barcode unique, and the MRP at or above the price", async () => {
    const [one, two] = [await h.createProduct(), await h.createProduct()];
    const variant = { sku: `NEW-${randomUUID().slice(0, 6)}`, barcode: "8901234567890", name: "Big", netQuantity: "2 units", weightGrams: 200, mrpPaise: 100_00, wholesaleMinQuantity: 6, wholesaleMultiple: 6, lowStockLevel: 5, attributeValueIds: [] };
    const add = async (id: string, extra: object) => (await admin.client.post(`/v1/admin/products/${id}/variants`, { ...variant, ...extra })).body.error?.fields?.[0]?.path;
    expect(await add(one.publicId, { barcode: "8901234567891" })).toBe("barcode");
    expect(await add(one.publicId, { wholesaleMinQuantity: 7 })).toBe("wholesaleMinQuantity");
    expect(await add(one.publicId, {})).toBeUndefined();
    expect(await add(two.publicId, { barcode: null })).toBe("sku");
    expect(await add(two.publicId, { sku: `OTHER-${randomUUID().slice(0, 6)}` })).toBe("barcode");
    const lower = await admin.client.put(`/v1/admin/products/${two.publicId}/variants/${two.variant.publicId}`, { ...variant, sku: two.variant.sku, barcode: null, mrpPaise: 80_00, archived: false });
    expect(lower.body.error.fields[0].path).toBe("mrpPaise");
  });
});

describe("store catalogue", () => {
  it("shows the text of a category, which stays when a change leaves it out", async () => {
    const { category } = await h.createProduct();
    const path = `/v1/admin/categories/${category.publicId}`;
    const input = { name: category.name, slug: category.slug, parentId: null, position: 0, minShelfPercent: null, minShelfDays: null };
    const inStore = async () => (await h.client("customer").get("/v1/store/categories")).body.data.find(({ slug }: { slug: string }) => slug === category.slug).description;
    expect(await inStore()).toBeNull();
    expect((await admin.client.patch(path, { ...input, description: " About it.\n\nMore. " })).body.description).toBe("About it.\n\nMore.");
    expect((await admin.client.patch(path, input)).status).toBe(200);
    expect(await inStore()).toBe("About it.\n\nMore.");
    expect((await admin.client.patch(path, { ...input, description: "x".repeat(2001) })).status).toBe(400);
    expect((await admin.client.patch(path, { ...input, description: "" })).body.description).toBeNull();
  });

  it("finds products by part of a word, by brand, and by a parent category", async () => {
    const product = await h.createProduct({ status: "PUBLISHED" });
    await db.product.update({ where: { id: product.id }, data: { searchKeywords: "ashwagandha stress" } });
    const parent = await db.category.create({ data: { name: "Top", slug: `top-${randomUUID()}` } });
    await db.category.update({ where: { id: product.category.id }, data: { parentId: parent.id } });
    const visitor = h.client("customer");
    const names = async (query: string) => (await visitor.get(`/v1/store/products?${query}`)).body.data?.map(({ name }: { name: string }) => name);
    expect(await names("q=ashwa")).toEqual([product.name]);
    expect(await names("q=ashwa%20nothing")).toEqual([]);
    expect(await names(`category=${parent.slug}`)).toEqual([product.name]);
    expect(await names(`brand=${product.brand.slug}&country=IN`)).toEqual([product.name]);
    expect(await names(`brand=${product.brand.slug}&country=US`)).toEqual([]);
    expect((await visitor.get('/v1/store/products?q=%2B%22(%40*')).status).toBe(200);
  });
});

describe("product import", () => {
  let brand: string;
  beforeAll(async () => void (brand = (await h.createProduct()).brand.name));
  const row = (extra: Partial<Record<Column, string>> = {}) => ({ product: `Import ${randomUUID()}`, brand, classification: "Food", variant: "500 g", sku: `I-${randomUUID().slice(0, 10)}`, netQuantity: "500 g", weight: "520", mrp: "499", ...extra });
  const table = (rows: Partial<Record<Column, string>>[]) => {
    const columns = Object.keys(COLUMNS) as Column[];
    return [columns.map((column) => COLUMNS[column]), ...rows.map((item) => columns.map((column) => item[column] ?? ""))];
  };
  const csv = (rows: Partial<Record<Column, string>>[]) => Buffer.from(table(rows).map((cells) => cells.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\r\n"));
  const xlsx = (rows: Partial<Record<Column, string>>[]) => {
    const letter = (index: number): string => (index >= 26 ? letter(Math.floor(index / 26) - 1) : "") + String.fromCharCode(65 + (index % 26));
    const sheet = table(rows).map((cells, line) => `<row r="${line + 1}">${cells.map((cell, index) => (cell ? `<c r="${letter(index)}${line + 1}" t="inlineStr"><is><t>${cell}</t></is></c>` : "")).join("")}</row>`).join("");
    const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
    const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
    return Buffer.from(zipSync({
      "[Content_Types].xml": strToU8('<?xml version="1.0"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"/>'),
      "xl/workbook.xml": strToU8(`<?xml version="1.0"?><workbook ${main} xmlns:r="${rel}"><sheets><sheet name="Products" sheetId="1" r:id="rId1"/></sheets></workbook>`),
      "xl/_rels/workbook.xml.rels": strToU8(`<?xml version="1.0"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/></Relationships>`),
      "xl/worksheets/sheet1.xml": strToU8(`<?xml version="1.0"?><worksheet ${main}><sheetData>${sheet}</sheetData></worksheet>`),
    }));
  };
  const send = (client: Staff["client"], data: Buffer, fileName = "products.csv") => upload(client, `/v1/admin/product-imports?fileName=${fileName}`, data);

  it("changes nothing until the mistakes are fixed or skipped by choice", async () => {
    const good = row({ retailPrice: "449.50" });
    const second = row({ product: good.product, variant: "1 kg", netQuantity: "1 kg", mrp: "899" });
    const bad = row({ brand: "No such brand", mrp: "abc", scheduleE1: "maybe" });
    const job = (await send(admin.client, csv([good, second, bad, row({ sku: good.sku, product: "Repeat" })]))).body;
    expect(job).toMatchObject({ status: "READY", rowCount: 4, errorCount: 2, importCount: 2 });
    expect(job.rows[2].errors.map(({ column }: { column: string }) => column)).toEqual(["Brand", "Contains Schedule E(1) ingredient", "MRP"]);
    expect(job.rows[3].errors).toEqual([{ column: "SKU", message: "This SKU is already used." }]);

    const apply = `/v1/admin/product-imports/${job.id}/apply`;
    expect((await admin.client.post(apply, { skipErrors: false })).status).toBe(409);
    expect(await db.product.count({ where: { name: good.product } })).toBe(0);
    expect((await admin.client.post(apply, { skipErrors: true })).body.status).toBe("APPLIED");
    const added = await db.product.findMany({ where: { name: good.product }, include: { variants: { include: { prices: true }, orderBy: { position: "asc" } } } });
    expect(added).toMatchObject([{ status: "DRAFT", variants: [{ sku: good.sku.toUpperCase(), mrpPaise: 499_00, prices: [{ pricePaise: 449_50 }] }, { mrpPaise: 899_00, prices: [] }] }]);
    expect((await admin.client.post(apply, { skipErrors: true })).status).toBe(409);
  });

  it("checks again when applying, because the catalogue may have changed", async () => {
    const item = row();
    const [first, second] = [(await send(admin.client, csv([item]))).body, (await send(admin.client, csv([item]))).body];
    expect([first.errorCount, second.errorCount]).toEqual([0, 0]);
    const results = await Promise.all([first, second].map(({ id }) => admin.client.post(`/v1/admin/product-imports/${id}/apply`, { skipErrors: false })));
    expect(results.map(({ status }) => status).filter((status) => status === 200)).toHaveLength(1);
    expect(await db.product.count({ where: { name: item.product } })).toBe(1);
  });

  it("reads Excel files, and refuses files that are not spreadsheets", async () => {
    const item = row({ barcode: "8901234567807" });
    const { body } = await send(admin.client, xlsx([item]), "products.xlsx");
    expect(body.rows).toMatchObject([{ line: 2, product: item.product, sku: item.sku, errors: [], willImport: true }]);
    for (const data of [PNG, Buffer.from("PK\x03\x04 broken"), Buffer.from("Name,Price\nA,1")]) expect((await send(admin.client, data)).status).toBe(400);
  });

  it("does not let someone set prices without that permission", async () => {
    const { body } = await send(editor.client, csv([row({ retailPrice: "100" })]));
    expect(body.rows[0].errors).toEqual([{ column: "Retail price", message: "You cannot set prices. Leave this column empty." }]);
  });
});
