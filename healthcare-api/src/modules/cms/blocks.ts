import { link, orNull, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import type { Transaction } from "../../lib/services.js";
import { fieldError } from "../customers/helpers.js";
import { imageView, showImage } from "../media/routes.js";

const LINKS = /\[([^\]\n]*)\]\(([^)\s]*)\)/g;

/** Plain text in which **bold** and [words](/page) are the only formatting. Each link is checked like any other. */
const formatted = (max: number) =>
  text(max).superRefine((value, context) => {
    for (const [, words, address] of value.matchAll(LINKS)) {
      if (!words?.trim() || !link.safeParse(address).success) context.addIssue({ code: "custom", message: `Check the link "${words}". Use a page such as /about-us, or an address that starts with https://.` });
    }
  });

const title = text(120).nullable();
const button = { linkLabel: text(60).nullable(), href: link.nullable() };
const imageId = publicId;
const count = (least: number, most: number) => z.number().int().min(least).max(most);

/** How a section looks. Only these choices exist, so every page keeps the design and its contrast. */
const look = z.object({
  background: z.enum(["NONE", "GRAY", "TINT", "OUTLINE"]),
  align: z.enum(["LEFT", "CENTER"]),
  space: z.enum(["NORMAL", "COMPACT", "LARGE"]),
});

/** Fields added after the first pages were saved are optional, so older versions stay valid. */
const block = <const T extends string, S extends z.core.$ZodLooseShape>(type: T, shape: S) => z.object({ type: z.literal(type), look: look.optional(), ...shape });

const card = z.object({ tag: text(40).nullable(), title: text(120), text: formatted(600).nullable(), imageId: imageId.nullable(), ...button });

/** The only kinds of content a page can hold. There is no block for HTML, so scripts cannot be added (CMS criterion 4). */
const shared = [
  /** `accent` is a last part of the heading in the accent colour. */
  block("heading", { text: text(160), accent: text(80).nullable().optional(), level: z.union([z.literal(2), z.literal(3)]) }),
  block("text", { text: formatted(10_000) }),
  block("list", { items: z.array(formatted(1000)).min(1, "Add at least one item.").max(60), numbered: z.boolean() }),
  block("quote", { text: text(1000), by: text(120).nullable() }),
  block("callout", { title, text: formatted(1000), ...button, tone: z.enum(["NEUTRAL", "INFO", "SUCCESS", "WARNING", "DANGER"]).optional() }),
  block("points", { title, marker: z.enum(["CHECK", "NUMBER", "DOT"]), columns: count(1, 2), items: z.array(z.object({ title: text(120), text: formatted(600).nullable() })).min(1, "Add at least one point.").max(30) }),
  block("table", {
    title,
    /** Only the first may be without a title: its cells are the names of the rows. */
    columns: z.array(z.string().trim().max(80, "Use 80 characters or fewer.")).min(2, "Use at least two columns.").max(6),
    rows: z.array(z.array(z.string().trim().max(300, "Use 300 characters or fewer."))).min(1, "Add at least one row.").max(60),
    /** The column to point out, counted from 0. */
    highlight: count(0, 5).nullable(),
    note: text(300).nullable(),
  }).refine(({ columns, rows }) => rows.every((row) => row.length === columns.length), { path: ["rows"], message: "Every row needs one cell for each column." })
    .refine(({ columns }) => columns.slice(1).every(Boolean), { path: ["columns"], message: "Give every column a title. Only the first may be empty." }),
  block("prosCons", { title, pros: z.array(formatted(300)).min(1, "Add at least one point.").max(20), cons: z.array(formatted(300)).min(1, "Add at least one point.").max(20) }),
  block("questions", { title, items: z.array(z.object({ question: text(250), answer: formatted(2000) })).min(1, "Add at least one question.").max(30) }),
  block("action", { title: text(120), text: text(400).nullable(), linkLabel: text(60), href: link, secondLabel: text(60).nullable(), secondHref: link.nullable() }),
  block("contents", { title }),
  block("share", { title }),
  block("products", { title, productIds: z.array(publicId).min(1, "Choose at least one product.").max(12) }),
  block("categories", { title, categoryIds: z.array(publicId).min(1, "Choose at least one category.").max(12) }),
  block("banners", {}),
  block("articles", { title, count: count(1, 12) }),
  block("faqs", { title, topic: text(80).nullable() }),
  block("newsletter", { title, text: text(300).nullable() }),
] as const;

const imageBlock = block("image", { imageId, caption: text(300).nullable(), size: z.enum(["SMALL", "MEDIUM", "FULL"]).optional() });
const heroBlock = block("hero", { title: text(120), text: text(400).nullable(), ...button, imageId: imageId.nullable() });
const splitBlock = block("split", { title, text: formatted(3000), imageId, side: z.enum(["LEFT", "RIGHT"]), ...button });
const authorBlock = block("author", { name: text(120), role: text(120).nullable(), text: formatted(600).nullable(), imageId: imageId.nullable() });
const enquiryBlock = block("enquiry", { title, text: text(300).nullable(), kind: z.enum(["CONTACT", "FEEDBACK"]), imageId: imageId.nullable().optional() });
const cardsBlock = block("cards", { title, columns: count(1, 3), items: z.array(card).min(1, "Add at least one card.").max(24) });

export const blockInput = z.discriminatedUnion("type", [...shared, imageBlock, heroBlock, splitBlock, authorBlock, enquiryBlock, cardsBlock]).openapi("ContentBlockInput");
export const MOST_BLOCKS = 100;
export const blocksInput = z.array(blockInput).max(MOST_BLOCKS, `Use ${MOST_BLOCKS} sections or fewer.`);
export type Block = z.output<typeof blockInput>;

const image = { image: orNull(imageView) };
export const blockView = z
  .discriminatedUnion("type", [
    ...shared,
    imageBlock.extend(image),
    heroBlock.extend(image),
    splitBlock.extend(image),
    authorBlock.extend(image),
    enquiryBlock.extend(image),
    cardsBlock.extend({ items: z.array(card.extend(image)) }),
  ])
  .openapi("ContentBlock");

const imageIds = (blocks: Block[]) => blocks.flatMap((item) => (item.type === "cards" ? item.items.map((one) => one.imageId) : "imageId" in item ? [item.imageId] : [])).filter((id) => typeof id === "string");

/** Everything a block points to must exist when it is saved. */
export async function assertBlockReferences(tx: Transaction, blocks: Block[]): Promise<void> {
  const checks = [
    { ids: imageIds, find: (ids: string[]) => tx.mediaAsset.count({ where: { publicId: { in: ids } } }), message: "One of the images no longer exists. Choose another." },
    { ids: (all: Block[]) => all.flatMap((item) => (item.type === "products" ? item.productIds : [])), find: (ids: string[]) => tx.product.count({ where: { publicId: { in: ids } } }), message: "One of the products no longer exists." },
    { ids: (all: Block[]) => all.flatMap((item) => (item.type === "categories" ? item.categoryIds : [])), find: (ids: string[]) => tx.category.count({ where: { publicId: { in: ids } } }), message: "One of the categories no longer exists." },
  ];
  for (const { ids, find, message } of checks) {
    for (const [index, item] of blocks.entries()) {
      const wanted = [...new Set(ids([item]))];
      if (wanted.length && (await find(wanted)) !== wanted.length) throw fieldError(`blocks.${index}`, message);
    }
  }
}

/** Adds the image details each block needs to be shown. */
export async function resolveBlocks(tx: Transaction, saved: unknown) {
  const blocks = blocksInput.parse(saved);
  const rows = await tx.mediaAsset.findMany({ where: { publicId: { in: imageIds(blocks) } } });
  const images = new Map(rows.map((row) => [row.publicId, showImage(row)]));
  const withImage = <T extends { imageId?: string | null }>(item: T) => ({ ...item, image: (item.imageId && images.get(item.imageId)) || null });
  return blocks.map((item) => {
    if (item.type === "cards") return { ...item, items: item.items.map(withImage) };
    // An enquiry form saved before pictures were possible has no imageId.
    return "imageId" in item || item.type === "enquiry" ? withImage(item) : item;
  });
}
