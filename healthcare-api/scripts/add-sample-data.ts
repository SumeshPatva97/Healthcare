// Fills an empty local catalogue with sample products, so the store can be looked at before real ones exist.
// Usage: npm run db:sample   (or: npm run db:sample -- --count 300)
// "npm run db:sample -- --pictures" only gives the sample products that exist the current pictures.
import { randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { loadEnv } from "../src/config/env.js";
import { addDays, indiaDate } from "../src/lib/dates.js";
import { createDatabase } from "../src/lib/dependencies.js";
import { createLocalMediaStore } from "../src/lib/media-store.js";
import { sellUntil } from "../src/modules/stock/shelf-life.js";

const { values } = parseArgs({ options: { count: { type: "string", default: "16" }, pictures: { type: "boolean", default: false } } });
const env = loadEnv(process.env);
if (env.NODE_ENV === "production") throw new Error("Sample products are only for local use.");
const count = Math.min(Math.max(Number(values.count) || 16, 1), 2000);
const db = createDatabase(env.DATABASE_URL);
const media = createLocalMediaStore(join(env.LOCAL_DATA_DIR, "media"), env.LOCAL_MEDIA_URL);

const CATEGORIES = { nutrition: "Sports nutrition", vitamins: "Vitamins and minerals", ayurveda: "Ayurveda", foods: "Healthy foods" };
const BRANDS = ["Sample Naturals", "Sample Fit", "Sample Veda"];
type Kind = { name: string; category: keyof typeof CATEGORIES; classKey: string; hsn: string; rupees: number; sizes: [string, number][]; ingredients: string[]; allergens: string | null };
const KINDS: Kind[] = [
  { name: "Whey Protein", category: "nutrition", classKey: "supplement", hsn: "21061000", rupees: 2499, sizes: [["1 kg", 1], ["2 kg", 1.85]], ingredients: ["Whey protein concentrate", "Cocoa powder", "Stevia"], allergens: "Milk" },
  { name: "Plant Protein", category: "nutrition", classKey: "supplement", hsn: "21061000", rupees: 1899, sizes: [["500 g", 0.55], ["1 kg", 1]], ingredients: ["Pea protein", "Brown rice protein"], allergens: null },
  { name: "Vitamin C Tablets", category: "vitamins", classKey: "supplement", hsn: "21069099", rupees: 349, sizes: [["60 tablets", 1], ["120 tablets", 1.8]], ingredients: ["Ascorbic acid"], allergens: null },
  { name: "Omega 3 Capsules", category: "vitamins", classKey: "supplement", hsn: "21069099", rupees: 799, sizes: [["60 capsules", 1]], ingredients: ["Fish oil", "Gelatin"], allergens: "Fish" },
  { name: "Ashwagandha Tablets", category: "ayurveda", classKey: "ayurvedic", hsn: "30049011", rupees: 299, sizes: [["60 tablets", 1], ["120 tablets", 1.85]], ingredients: ["Withania somnifera root extract"], allergens: null },
  { name: "Triphala Powder", category: "ayurveda", classKey: "ayurvedic", hsn: "30049011", rupees: 199, sizes: [["100 g", 1], ["200 g", 1.8]], ingredients: ["Amla", "Haritaki", "Bibhitaki"], allergens: null },
  { name: "Peanut Butter", category: "foods", classKey: "food", hsn: "20081100", rupees: 449, sizes: [["500 g", 0.6], ["1 kg", 1]], ingredients: ["Roasted peanuts"], allergens: "Peanuts" },
  { name: "Rolled Oats", category: "foods", classKey: "food", hsn: "11041200", rupees: 249, sizes: [["1 kg", 1]], ingredients: ["Whole grain oats"], allergens: "Gluten" },
];

const SUMMARY = "A sample product for trying out the store.";
const PICTURES = fileURLToPath(new URL("./sample-pictures/", import.meta.url));
const fileOf = (kind: Kind) => kind.name.toLowerCase().replaceAll(" ", "-");

/** Two pictures of each pack: the front, and nearer. "SAMPLE" is printed on it, so nobody mistakes it for a real product. */
async function addPictures(kind: Kind): Promise<bigint[]> {
  const ids: bigint[] = [];
  for (const [suffix, words] of [["", "Sample pack of"], ["-close", "Close view of the sample pack of"]]) {
    const [data, storageKey] = [await readFile(join(PICTURES, `${fileOf(kind)}${suffix}.webp`)), randomUUID()];
    const { id } = await db.mediaAsset.create({ data: { storageKey, url: await media.put(storageKey, data, "image/webp"), fileName: `${fileOf(kind)}${suffix}.webp`, mimeType: "image/webp", sizeBytes: data.length, width: 800, height: 800, alt: `${words} ${kind.name.toLowerCase()}` } });
    ids.push(id);
  }
  return ids;
}
const asMedia = (ids: bigint[]) => ids.map((assetId, position) => ({ assetId, position }));

/** Changes only products that this script made. The earlier pictures stay in the library. */
async function renewPictures(): Promise<number> {
  let changed = 0;
  for (const kind of KINDS) {
    const products = await db.product.findMany({ where: { slug: { startsWith: "sample-", endsWith: `-${fileOf(kind)}` }, summary: SUMMARY }, select: { id: true } });
    if (!products.length) continue;
    const pictures = asMedia(await addPictures(kind));
    for (const { id } of products) await db.product.update({ where: { id }, data: { media: { deleteMany: {}, create: pictures } } });
    changed += products.length;
  }
  return changed;
}

async function addProducts(): Promise<void> {

  if (await db.product.count()) throw new Error("This database already has products. Nothing was added.");
  const lists = await db.priceList.findMany({ where: { defaultFor: { not: null } } });
  const listId = (kind: string) => lists.find(({ defaultFor }) => defaultFor === kind)!.id;
  const [warehouse, classes, today] = [await db.warehouse.findFirstOrThrow(), await db.regulatoryClass.findMany(), indiaDate()];
  const brands = await Promise.all(BRANDS.map((name, index) => db.brand.upsert({ where: { name }, update: {}, create: { name, slug: name.toLowerCase().replaceAll(" ", "-"), ownership: index === 1 ? "THIRD_PARTY" : "OWNED" } })));
  const categories = new Map<string, bigint>();
  for (const [index, [slug, name]] of Object.entries(CATEGORIES).entries()) categories.set(slug, (await db.category.upsert({ where: { slug }, update: {}, create: { slug, name, position: index, description: `Sample text about ${name.toLowerCase()}.\n\nWrite your own under Catalogue setup in the admin panel.` } })).id);
  const taxes = new Map<string, bigint>();
  for (const { hsn } of KINDS) {
    const row = await db.taxClass.upsert({ where: { hsnCode: hsn }, update: {}, create: { hsnCode: hsn, name: "Sample rate, not checked", rates: { create: { rateBasisPoints: 500, startsOn: new Date("2026-01-01") } } } });
    taxes.set(hsn, row.id);
  }
  const images = new Map<Kind, bigint[]>();
  for (const kind of KINDS) images.set(kind, await addPictures(kind));

  for (let index = 0; index < count; index++) {
    const kind = KINDS[index % KINDS.length]!;
    const brand = brands[(index + Math.floor(index / KINDS.length)) % brands.length]!;
    const slug = `sample-${index + 1}-${kind.name.toLowerCase().replaceAll(" ", "-")}`;
    const [manufacturedOn, expiresOn] = [addDays(today, -40), addDays(today, 600)];
    await db.product.create({
      data: {
        slug, name: `Sample ${kind.name}${index >= KINDS.length ? ` ${index + 1}` : ""}`, status: "PUBLISHED", publishedAt: new Date(Date.now() - index * 60_000),
        brandId: brand.id, brandName: brand.name, classId: classes.find(({ key }) => key === kind.classKey)!.id, taxClassId: taxes.get(kind.hsn)!,
        summary: SUMMARY, description: "This is a sample product. It is not for sale.\n\nReplace it with a real one before launch.",
        categories: { create: { categoryId: categories.get(kind.category)! } },
        media: { create: asMedia(images.get(kind)!) },
        ingredients: { create: kind.ingredients.map((name, position) => ({ name, position })) },
        nutrients: { create: [{ position: 0, name: "Energy", per100: "380 kcal" }, { position: 1, name: "Protein", per100: "24 g" }] },
        compliance: {
          create: {
            usage: "Follow the directions on the pack.", warnings: "Keep out of reach of children.", allergens: kind.allergens, storage: "Store in a cool, dry place.", bestBefore: "18 months from manufacture",
            manufacturerName: "Sample Foods", manufacturerAddress: "Pune, Maharashtra", countryOfOrigin: index % 5 === 3 ? "DE" : "IN", containsScheduleE1: false,
          },
        },
        variants: {
          create: kind.sizes.map(([name, factor], position) => {
            const pricePaise = Math.round(kind.rupees * factor) * 100;
            const mrpPaise = Math.round(pricePaise * 1.2);
            // One product in seven has no stock, and one in five is running low.
            const onHand = index % 7 === 6 ? 0 : index % 5 === 4 ? 6 : 120;
            return {
              name, netQuantity: name, position, sku: `SAMPLE-${index + 1}-${position + 1}`, weightGrams: 500, mrpPaise, wholesaleMinQuantity: 6, wholesaleMultiple: 6,
              prices: { create: [{ priceListId: listId("RETAIL"), minQuantity: 1, pricePaise }, { priceListId: listId("WHOLESALE"), minQuantity: 1, pricePaise: Math.round(pricePaise * 0.7) }, { priceListId: listId("WHOLESALE"), minQuantity: 24, pricePaise: Math.round(pricePaise * 0.62) }] },
              batches: { create: { batchNumber: "SAMPLE", manufacturedOn, expiresOn, mrpPaise, sellUntil: sellUntil(manufacturedOn, expiresOn, { percent: 30, days: 60 }), levels: { create: { warehouseId: warehouse.id, onHand, movements: onHand ? { create: { type: "RECEIPT", quantity: onHand, reason: "Sample stock" } } : undefined } } } },
            };
          }),
        },
      },
    });
  }
}

try {
  if (values.pictures) process.stdout.write(`${await renewPictures()} sample products have new pictures.\n`);
  else {
    await addProducts();
    process.stdout.write(`Added ${count} sample products.\n`);
  }
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
