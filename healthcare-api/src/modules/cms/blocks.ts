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

/** The only kinds of content a page can hold. There is no block for HTML, so scripts cannot be added (CMS criterion 4). */
const shared = [
  z.object({ type: z.literal("heading"), text: text(160), level: z.union([z.literal(2), z.literal(3)]) }),
  z.object({ type: z.literal("text"), text: formatted(10_000) }),
  z.object({ type: z.literal("list"), items: z.array(formatted(1000)).min(1, "Add at least one item.").max(60), numbered: z.boolean() }),
  z.object({ type: z.literal("quote"), text: text(1000), by: text(120).nullable() }),
  z.object({ type: z.literal("callout"), title, text: formatted(1000), ...button }),
  z.object({ type: z.literal("products"), title, productIds: z.array(publicId).min(1, "Choose at least one product.").max(12) }),
  z.object({ type: z.literal("categories"), title, categoryIds: z.array(publicId).min(1, "Choose at least one category.").max(12) }),
  z.object({ type: z.literal("banners") }),
  z.object({ type: z.literal("articles"), title, count: z.number().int().min(1).max(12) }),
  z.object({ type: z.literal("faqs"), title, topic: text(80).nullable() }),
  z.object({ type: z.literal("newsletter"), title, text: text(300).nullable() }),
  z.object({ type: z.literal("enquiry"), title, text: text(300).nullable(), kind: z.enum(["CONTACT", "FEEDBACK"]) }),
] as const;

const imageBlock = z.object({ type: z.literal("image"), imageId: publicId, caption: text(300).nullable() });
const heroBlock = z.object({ type: z.literal("hero"), title: text(120), text: text(400).nullable(), ...button, imageId: publicId.nullable() });
export const blockInput = z.discriminatedUnion("type", [...shared, imageBlock, heroBlock]).openapi("ContentBlockInput");
export const blocksInput = z.array(blockInput).max(100, "Use 100 sections or fewer.");
export type Block = z.output<typeof blockInput>;

export const blockView = z
  .discriminatedUnion("type", [
    ...shared,
    imageBlock.extend({ image: orNull(imageView) }),
    heroBlock.extend({ image: orNull(imageView) }),
  ])
  .openapi("ContentBlock");

const imageIds = (blocks: Block[]) => blocks.flatMap((block) => ("imageId" in block && block.imageId ? [block.imageId] : []));

/** Everything a block points to must exist when it is saved. */
export async function assertBlockReferences(tx: Transaction, blocks: Block[]): Promise<void> {
  const checks = [
    { ids: imageIds, find: (ids: string[]) => tx.mediaAsset.count({ where: { publicId: { in: ids } } }), message: "One of the images no longer exists. Choose another." },
    { ids: (all: Block[]) => all.flatMap((block) => (block.type === "products" ? block.productIds : [])), find: (ids: string[]) => tx.product.count({ where: { publicId: { in: ids } } }), message: "One of the products no longer exists." },
    { ids: (all: Block[]) => all.flatMap((block) => (block.type === "categories" ? block.categoryIds : [])), find: (ids: string[]) => tx.category.count({ where: { publicId: { in: ids } } }), message: "One of the categories no longer exists." },
  ];
  for (const { ids, find, message } of checks) {
    for (const [index, block] of blocks.entries()) {
      const wanted = [...new Set(ids([block]))];
      if (wanted.length && (await find(wanted)) !== wanted.length) throw fieldError(`blocks.${index}`, message);
    }
  }
}

/** Adds the image details each block needs to be shown. */
export async function resolveBlocks(tx: Transaction, saved: unknown) {
  const blocks = blocksInput.parse(saved);
  const rows = await tx.mediaAsset.findMany({ where: { publicId: { in: imageIds(blocks) } } });
  const images = new Map(rows.map((row) => [row.publicId, showImage(row)]));
  return blocks.map((block) => ("imageId" in block ? { ...block, image: (block.imageId && images.get(block.imageId)) || null } : block));
}
