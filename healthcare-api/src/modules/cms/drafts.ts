import { found } from "../access/actor.js";
import type { Transaction } from "../../lib/services.js";
import { blockInput, type Block } from "./blocks.js";
import { showContent } from "./pages.js";

/** What someone is writing, kept outside the database until they save it. */
export type Draft = { page: string; title: string; excerpt: string | null; coverId: string | null; blocks: Block[] };
export const DRAFT_SECONDS = 3600;
export const draftKey = (name: string) => `page-draft:${name}`;

/** While someone is writing, a section may still lack a text or a picture. The others can be shown already. */
export function usableBlocks(blocks: unknown[]): { blocks: Block[]; incomplete: number[] } {
  const read = blocks.map((block) => blockInput.safeParse(block));
  return { blocks: read.flatMap(({ data }) => data ?? []), incomplete: read.flatMap(({ success }, index) => (success ? [] : [index])) };
}

export async function showDraft(tx: Transaction, { page: id, title, excerpt, coverId, blocks }: Draft) {
  const page = found(await tx.page.findUnique({ where: { publicId: id } }), "page");
  const cover = coverId ? await tx.mediaAsset.findUnique({ where: { publicId: coverId } }) : null;
  return showContent(tx, page, { title: title.trim() || "No title yet", excerpt, blocks, cover, createdAt: new Date(), seoTitle: null, seoDescription: null, seoImage: null, canonical: null, noindex: true, schemaMarkup: null });
}
