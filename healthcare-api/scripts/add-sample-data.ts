// Fills an empty local catalogue with sample products, so the store can be looked at before real ones exist.
// Usage: npm run db:sample   (or: npm run db:sample -- --count 300)
import { randomUUID } from "node:crypto";
import { join } from "node:path";
import { parseArgs } from "node:util";
import { crc32, deflateSync } from "node:zlib";
import { loadEnv } from "../src/config/env.js";
import { addDays, indiaDate } from "../src/lib/dates.js";
import { createDatabase } from "../src/lib/dependencies.js";
import { createLocalMediaStore } from "../src/lib/media-store.js";
import { sellUntil } from "../src/modules/stock/shelf-life.js";

const { values } = parseArgs({ options: { count: { type: "string", default: "16" } } });
const env = loadEnv(process.env);
if (env.NODE_ENV === "production") throw new Error("Sample products are only for local use.");
const count = Math.min(Math.max(Number(values.count) || 16, 1), 2000);
const db = createDatabase(env.DATABASE_URL);
const media = createLocalMediaStore(join(env.LOCAL_DATA_DIR, "media"), env.LOCAL_MEDIA_URL);

const CATEGORIES = { nutrition: "Sports nutrition", vitamins: "Vitamins and minerals", ayurveda: "Ayurveda", foods: "Healthy foods" };
const BRANDS = ["Sample Naturals", "Sample Fit", "Sample Veda"];
type Kind = { name: string; category: keyof typeof CATEGORIES; classKey: string; hsn: string; rupees: number; sizes: [string, number][]; ingredients: string[]; allergens: string | null; colour: [number, number, number] };
const KINDS: Kind[] = [
  { name: "Whey Protein", category: "nutrition", classKey: "supplement", hsn: "21061000", rupees: 2499, sizes: [["1 kg", 1], ["2 kg", 1.85]], ingredients: ["Whey protein concentrate", "Cocoa powder", "Stevia"], allergens: "Milk", colour: [46, 125, 160] },
  { name: "Plant Protein", category: "nutrition", classKey: "supplement", hsn: "21061000", rupees: 1899, sizes: [["500 g", 0.55], ["1 kg", 1]], ingredients: ["Pea protein", "Brown rice protein"], allergens: null, colour: [90, 140, 70] },
  { name: "Vitamin C Tablets", category: "vitamins", classKey: "supplement", hsn: "21069099", rupees: 349, sizes: [["60 tablets", 1], ["120 tablets", 1.8]], ingredients: ["Ascorbic acid"], allergens: null, colour: [220, 140, 40] },
  { name: "Omega 3 Capsules", category: "vitamins", classKey: "supplement", hsn: "21069099", rupees: 799, sizes: [["60 capsules", 1]], ingredients: ["Fish oil", "Gelatin"], allergens: "Fish", colour: [190, 120, 60] },
  { name: "Ashwagandha Tablets", category: "ayurveda", classKey: "ayurvedic", hsn: "30049011", rupees: 299, sizes: [["60 tablets", 1], ["120 tablets", 1.85]], ingredients: ["Withania somnifera root extract"], allergens: null, colour: [70, 110, 60] },
  { name: "Triphala Powder", category: "ayurveda", classKey: "ayurvedic", hsn: "30049011", rupees: 199, sizes: [["100 g", 1], ["200 g", 1.8]], ingredients: ["Amla", "Haritaki", "Bibhitaki"], allergens: null, colour: [120, 90, 50] },
  { name: "Peanut Butter", category: "foods", classKey: "food", hsn: "20081100", rupees: 449, sizes: [["500 g", 0.6], ["1 kg", 1]], ingredients: ["Roasted peanuts"], allergens: "Peanuts", colour: [170, 110, 50] },
  { name: "Rolled Oats", category: "foods", classKey: "food", hsn: "11041200", rupees: 249, sizes: [["1 kg", 1]], ingredients: ["Whole grain oats"], allergens: "Gluten", colour: [180, 150, 100] },
];

/** A plain drawing of a jar, so nobody mistakes it for a real product photo. */
function drawJar([red, green, blue]: [number, number, number]): Buffer {
  const size = 480;
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const across = Math.abs(x - size / 2);
      const lid = y > 90 && y < 140 && across < 105;
      const jar = y >= 145 && y < 400 && across < 125;
      const label = y > 210 && y < 330 && across < 125;
      const colour = label ? [245, 245, 240] : jar ? [red, green, blue] : lid ? [60, 65, 75] : [228, 233, 238];
      rows.set(colour, y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const [length, check] = [Buffer.alloc(4), Buffer.alloc(4)];
    length.writeUInt32BE(data.length);
    check.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, check]);
  };
  const header = Buffer.alloc(13);
  header.writeUInt32BE(size, 0);
  header.writeUInt32BE(size, 4);
  header.set([8, 2, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", header), chunk("IDAT", deflateSync(rows)), chunk("IEND", Buffer.alloc(0))]);
}

try {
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
  const images = new Map<Kind, { id: bigint }>();
  for (const kind of KINDS) {
    const [data, storageKey] = [drawJar(kind.colour), randomUUID()];
    images.set(kind, await db.mediaAsset.create({ data: { storageKey, url: await media.put(storageKey, data, "image/png"), fileName: "sample.png", mimeType: "image/png", sizeBytes: data.length, width: 480, height: 480, alt: `Drawing of a jar of ${kind.name.toLowerCase()}` } }));
  }

  for (let index = 0; index < count; index++) {
    const kind = KINDS[index % KINDS.length]!;
    const brand = brands[(index + Math.floor(index / KINDS.length)) % brands.length]!;
    const slug = `sample-${index + 1}-${kind.name.toLowerCase().replaceAll(" ", "-")}`;
    const [manufacturedOn, expiresOn] = [addDays(today, -40), addDays(today, 600)];
    await db.product.create({
      data: {
        slug, name: `Sample ${kind.name}${index >= KINDS.length ? ` ${index + 1}` : ""}`, status: "PUBLISHED", publishedAt: new Date(Date.now() - index * 60_000),
        brandId: brand.id, brandName: brand.name, classId: classes.find(({ key }) => key === kind.classKey)!.id, taxClassId: taxes.get(kind.hsn)!,
        summary: "A sample product for trying out the store.", description: "This is a sample product. It is not for sale.\n\nReplace it with a real one before launch.",
        categories: { create: { categoryId: categories.get(kind.category)! } },
        media: { create: { assetId: images.get(kind)!.id } },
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
  process.stdout.write(`Added ${count} sample products.\n`);
} catch (error) {
  process.stderr.write(`${(error as Error).message}\n`);
  process.exitCode = 1;
} finally {
  await db.$disconnect();
}
