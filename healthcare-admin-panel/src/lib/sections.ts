import type { components } from "./api/schema";

export type Block = components["schemas"]["ContentBlockInput"];
export type SectionType = Block["type"];
export type SectionOf<T extends SectionType> = Extract<Block, { type: T }>;

type Kind = { name: string; about: string };

/** The choices under "Add a section", in the order they are shown. */
export const SECTION_GROUPS: { title: string; kinds: Partial<Record<SectionType, Kind>> }[] = [
  {
    title: "Text",
    kinds: {
      heading: { name: "Heading", about: "Starts a new part of the page" },
      text: { name: "Text", about: "Paragraphs with bold words and links" },
      list: { name: "List", about: "Simple points or numbers" },
      quote: { name: "Quote", about: "Words of someone else, with their name" },
      callout: { name: "Highlighted box", about: "A tip, notice or warning that stands out" },
      contents: { name: "Table of contents", about: "Links to every heading, made automatically" },
    },
  },
  {
    title: "Pictures",
    kinds: {
      image: { name: "Image", about: "One picture with a caption, in three widths" },
      split: { name: "Text with image", about: "Text on one side, a picture on the other" },
      hero: { name: "Large opening section", about: "A big title with a picture and a button" },
      cards: { name: "Cards", about: "Boxes with a picture, text and button, up to three in a row" },
    },
  },
  {
    title: "Lists and comparisons",
    kinds: {
      points: { name: "Steps or key points", about: "Points with a title, a tick or a number" },
      table: { name: "Comparison table", about: "Rows and columns, with one column marked as best" },
      prosCons: { name: "Pros and cons", about: "What speaks for it and what against it" },
      questions: { name: "Questions of this page", about: "Search engines can show these too" },
      faqs: { name: "Questions and answers", about: "Taken from the shared list of the website" },
    },
  },
  {
    title: "Products and articles",
    kinds: {
      products: { name: "Chosen products", about: "Products you pick, with price and stock" },
      categories: { name: "Chosen categories", about: "Links to parts of the shop" },
      articles: { name: "Latest articles", about: "The newest articles, always up to date" },
      banners: { name: "Banners", about: "The banners that are live now" },
    },
  },
  {
    title: "Contact and sharing",
    kinds: {
      action: { name: "Call to action", about: "A clear next step with one or two buttons" },
      enquiry: { name: "Contact form", about: "Messages arrive as leads. A picture can go behind it" },
      newsletter: { name: "Newsletter sign-up", about: "Collects email addresses with consent" },
      author: { name: "Author", about: "Who wrote it, with a photo and a few words" },
      share: { name: "Share buttons", about: "WhatsApp, Facebook, X, LinkedIn and email" },
    },
  },
];

export const SECTION_NAMES = Object.fromEntries(SECTION_GROUPS.flatMap(({ kinds }) => Object.entries(kinds).map(([type, { name }]) => [type, name]))) as Record<SectionType, string>;

const button = { linkLabel: null, href: null };
export const EMPTY_CARD = { tag: null, title: "", text: null, imageId: null, ...button };
export const EMPTY_POINT = { title: "", text: null };
export const EMPTY_QUESTION = { question: "", answer: "" };

export const EMPTY: { [K in SectionType]: SectionOf<K> } = {
  heading: { type: "heading", text: "", level: 2 },
  text: { type: "text", text: "" },
  list: { type: "list", items: [], numbered: false },
  quote: { type: "quote", text: "", by: null },
  callout: { type: "callout", title: null, text: "", ...button, tone: "INFO" },
  contents: { type: "contents", title: null },
  image: { type: "image", imageId: "", caption: null },
  split: { type: "split", title: null, text: "", imageId: "", side: "RIGHT", ...button },
  hero: { type: "hero", title: "", text: null, ...button, imageId: null },
  cards: { type: "cards", title: null, columns: 3, items: [EMPTY_CARD] },
  points: { type: "points", title: null, marker: "CHECK", columns: 1, items: [EMPTY_POINT] },
  table: { type: "table", title: null, columns: ["", ""], rows: [["", ""]], highlight: null, note: null },
  prosCons: { type: "prosCons", title: null, pros: [], cons: [] },
  questions: { type: "questions", title: null, items: [EMPTY_QUESTION] },
  faqs: { type: "faqs", title: null, topic: null },
  products: { type: "products", title: null, productIds: [] },
  categories: { type: "categories", title: null, categoryIds: [] },
  articles: { type: "articles", title: null, count: 3 },
  banners: { type: "banners" },
  action: { type: "action", title: "", text: null, linkLabel: "", href: "", secondLabel: null, secondHref: null },
  enquiry: { type: "enquiry", title: null, text: null, kind: "CONTACT" },
  newsletter: { type: "newsletter", title: null, text: null },
  author: { type: "author", name: "", role: null, text: null, imageId: null },
  share: { type: "share", title: null },
};

/** A few words that tell a closed section apart from the others. */
export function summaryOf(block: Block): string {
  if (block.type === "heading" || block.type === "text" || block.type === "quote") return block.text;
  if (block.type === "author") return block.name;
  if (block.type === "list") return block.items.join(", ");
  if ("title" in block && block.title) return block.title;
  return "text" in block && block.text ? block.text : "";
}

/** Boxes with one entry on each line keep empty lines while someone types. They are left out when saved. */
const lines = (items: string[]) => items.map((item) => item.trim()).filter(Boolean);
export function cleaned(block: Block): Block {
  if (block.type === "list") return { ...block, items: lines(block.items) };
  return block.type === "prosCons" ? { ...block, pros: lines(block.pros), cons: lines(block.cons) } : block;
}

/** Turns a title into a web address, such as benefits-of-whey. */
export const addressFrom = (title: string) =>
  title.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ").replace(/['’]/g, "").replace(/[^a-z0-9]+/g, "-").slice(0, 160).replace(/^-+|-+$/g, "");
