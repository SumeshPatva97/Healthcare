import { breadcrumbData, siteUrl } from "./catalogue-seo";
import type { PageContent } from "./content";

type Entry = Record<string, unknown>;

/** Names used for the same thing. If staff add one of them, the website leaves out its own. */
const ARTICLE = new Set(["Article", "BlogPosting", "NewsArticle", "MedicalWebPage"]);
const family = (type: unknown) => (typeof type === "string" && ARTICLE.has(type) ? "Article" : type);

function typesOf(entry: Entry): unknown[] {
  const inside = Array.isArray(entry["@graph"]) ? entry["@graph"].flatMap((item: Entry | null) => (item && typeof item === "object" ? typesOf(item) : [])) : [];
  return [entry["@type"]].flat().map(family).concat(inside);
}

/** The words a reader sees, without the marks for bold and links. */
const plain = (text: string) => text.replace(/\*\*([^*\n]+)\*\*/g, "$1").replace(/\[([^\]\n]+)\]\([^)\s]+\)/g, "$1");

function article(page: PageContent): Entry {
  const author = page.blocks.find((block) => block.type === "author");
  const store = { "@type": "Organization", name: "Healtheasy", url: siteUrl("/") };
  const picture = page.seoImage ?? page.cover;
  return {
    "@context": "https://schema.org",
    "@type": "BlogPosting",
    headline: page.title,
    description: page.seoDescription ?? page.excerpt ?? undefined,
    image: picture ? [siteUrl(picture.url)] : undefined,
    datePublished: page.publishedAt,
    dateModified: page.publishedAt && page.publishedAt > page.updatedAt ? page.publishedAt : page.updatedAt,
    author: author ? { "@type": "Person", name: author.name, jobTitle: author.role ?? undefined } : store,
    publisher: store,
    mainEntityOfPage: siteUrl(page.path),
  };
}

function questions(page: PageContent): Entry | null {
  const items = page.blocks.flatMap((block) => (block.type === "questions" ? block.items : []));
  if (!items.length) return null;
  return {
    "@context": "https://schema.org",
    "@type": "FAQPage",
    mainEntity: items.map(({ question, answer }) => ({ "@type": "Question", name: question, acceptedAnswer: { "@type": "Answer", text: plain(answer) } })),
  };
}

/** What a page tells search engines: the website's own entries, unless staff wrote one of the same kind, and then theirs. */
export function pageEntries(page: PageContent): Entry[] {
  const own = page.kind === "ARTICLE"
    ? [article(page), breadcrumbData([{ name: "Home", path: "/" }, { name: "Articles", path: "/articles" }, { name: page.title, path: page.path }]), questions(page)]
    : [questions(page)];
  const written = new Set(page.structuredData.flatMap(typesOf));
  return [...own.filter((entry) => entry !== null).filter((entry) => !typesOf(entry).some((type) => written.has(type))), ...page.structuredData];
}
