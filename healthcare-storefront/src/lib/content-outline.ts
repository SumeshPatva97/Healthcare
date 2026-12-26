import type { components } from "./api/schema";

type Block = components["schemas"]["ContentBlock"];
export type OutlineEntry = { id: string; text: string; level: 2 | 3 };

/** Their titles are labels, not places a reader would want to jump to. */
const SKIPPED = new Set<Block["type"]>(["contents", "share", "callout", "newsletter"]);

const headingOf = (block: Block): Omit<OutlineEntry, "id"> | null => {
  if (block.type === "heading") return { text: [block.text, block.accent].filter(Boolean).join(" "), level: block.level };
  return !SKIPPED.has(block.type) && "title" in block && block.title ? { text: block.title, level: 2 } : null;
};

/** A place in the page for each section with a heading, in the order of the sections. Letters of every language stay readable. */
export function outline(blocks: Block[]): (OutlineEntry | null)[] {
  const used = new Map<string, number>();
  return blocks.map((block) => {
    const heading = headingOf(block);
    if (!heading) return null;
    const words = heading.text.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-|-$/g, "");
    const id = `part-${words}`;
    const times = (used.get(id) ?? 0) + 1;
    used.set(id, times);
    // Two dashes never come from the words, so a number cannot meet another heading.
    return { ...heading, id: times > 1 ? `${id}--${times}` : id };
  });
}
