import Link from "next/link";
import { signUp } from "@/app/newsletter/actions";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/server";
import { loadCategories } from "@/lib/catalogue-public";
import { loadLayout, type PageContent } from "@/lib/content";
import { outline, type OutlineEntry } from "@/lib/content-outline";
import { pageEntries } from "@/lib/content-seo";
import { formatDate } from "@/lib/labels";
import { JsonLd } from "./catalogue/json-ld";
import {
  ActionSection, AuthorSection, below, ButtonLink, CalloutSection, CardsSection, ContentsSection, HeadingSection, ImageSection, Paragraphs, PointsSection, ProsConsSection,
  QuestionList, READING, Section, ShareSection, SplitSection, TableSection, Title, type HeadingLevel,
} from "./content-sections";
import { EnquiryForm } from "./enquiry-form";
import { FormattedText } from "./formatted-text";
import { Picture } from "./picture";
import { ProductGrid } from "./product-card";
import { ActionForm, FormCheckbox, FormField } from "./ui/action-form";

type Block = components["schemas"]["ContentBlock"];

export function ArticleList({ articles, heading: Heading = "h3" }: { articles: components["schemas"]["ArticleSummary"][]; heading?: HeadingLevel }) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {articles.map((article) => (
        <li key={article.slug} className="relative space-y-3 card p-5 hover:border-control">
          {article.cover && <Picture image={article.cover} />}
          <Heading className="font-bold"><Link href={article.path} className="after:absolute after:inset-0 after:rounded-2xl">{article.title}</Link></Heading>
          {article.excerpt && <p className="text-muted">{article.excerpt}</p>}
          <p className="text-sm text-muted">{formatDate(article.publishedAt)}</p>
        </li>
      ))}
    </ul>
  );
}

async function Articles({ title, count }: { title: string | null; count: number }) {
  const { data } = await api.GET("/v1/store/content/articles", { params: { query: { pageSize: count } } });
  if (!data?.data.length) return null;
  return <section className="space-y-5"><Title>{title}</Title><ArticleList articles={data.data} heading={below(title)} /></section>;
}

/** Visitors see nothing in place of an empty section. Staff looking at a preview are told why. */
const Nothing = ({ preview, children }: { preview: boolean; children: string }) => preview && <p className="rounded-2xl border border-dashed border-control p-5 text-muted">{children}</p>;

async function Products({ title, productIds, preview }: { title: string | null; productIds: string[]; preview: boolean }) {
  const { data } = await api.GET("/v1/store/products", { params: { query: { ids: productIds.join(","), pageSize: productIds.length } } });
  if (!data?.data.length) return <Nothing preview={preview}>None of the chosen products is on sale, so visitors see nothing here.</Nothing>;
  return <section className="space-y-5"><Title>{title}</Title><ProductGrid products={data.data} heading={below(title)} /></section>;
}

async function Categories({ title, categoryIds, preview }: { title: string | null; categoryIds: string[]; preview: boolean }) {
  const all = await loadCategories();
  const chosen = categoryIds.flatMap((id) => all.find((row) => row.id === id) ?? []);
  if (!chosen.length) return <Nothing preview={preview}>None of the chosen categories is in use, so visitors see nothing here.</Nothing>;
  return (
    <section className="space-y-5">
      <Title>{title}</Title>
      <ul className="grid grid-cols-2 gap-3 sm:gap-4 md:grid-cols-3 lg:grid-cols-4">
        {chosen.map(({ id, slug, name }) => <li key={id}><Link href={`/categories/${slug}`} className="flex h-full min-h-20 items-center card p-4 text-lg font-bold break-words hover:border-control">{name}</Link></li>)}
      </ul>
    </section>
  );
}

async function Faqs({ title, topic }: { title: string | null; topic: string | null }) {
  const { data } = await api.GET("/v1/store/content/faqs");
  const rows = (data?.data ?? []).filter((row) => !topic || row.topic === topic);
  if (!rows.length) return null;
  return <QuestionList title={title} items={rows.map(({ question, answer }) => ({ question, answer: <p className="whitespace-pre-line">{answer}</p> }))} />;
}

async function Banners() {
  const { banners } = await loadLayout();
  if (!banners.length) return null;
  return (
    <ul className="grid gap-5 md:grid-cols-2">
      {banners.map((banner) => (
        <li key={banner.id} className="space-y-3 card p-5">
          {banner.image && <Picture image={banner.image} />}
          <h2 className="text-xl font-bold">{banner.title}</h2>
          {banner.text && <p className="text-muted">{banner.text}</p>}
          <ButtonLink {...banner} />
        </li>
      ))}
    </ul>
  );
}

type BlockProps = { block: Block; page: PageContent; entries: OutlineEntry[]; preview: boolean };

function BlockView({ block, page, entries, preview }: BlockProps) {
  switch (block.type) {
    case "heading":
      return <HeadingSection {...block} />;
    case "text":
      return <div className={`space-y-4 ${READING}`}><Paragraphs text={block.text} /></div>;
    case "list": {
      const List = block.numbered ? "ol" : "ul";
      return <List className={`space-y-2 pl-6 text-left ${READING} ${block.numbered ? "list-decimal" : "list-disc"}`}>{block.items.map((item, index) => <li key={index}><FormattedText text={item} /></li>)}</List>;
    }
    case "image":
      return <ImageSection {...block} />;
    case "quote":
      return <figure className={READING}><blockquote className="text-xl font-semibold">{block.text}</blockquote>{block.by && <figcaption className="mt-2 text-muted">{block.by}</figcaption>}</figure>;
    case "callout":
      return <CalloutSection {...block} />;
    case "split":
      return <SplitSection {...block} />;
    case "points":
      return <PointsSection {...block} />;
    case "cards":
      return <CardsSection {...block} />;
    case "table":
      return <TableSection {...block} />;
    case "prosCons":
      return <ProsConsSection {...block} />;
    case "questions":
      return <QuestionList title={block.title} items={block.items.map(({ question, answer }) => ({ question, answer: <Paragraphs text={answer} /> }))} />;
    case "action":
      return <ActionSection {...block} />;
    case "author":
      return <AuthorSection {...block} />;
    case "contents":
      return <ContentsSection title={block.title} entries={entries} />;
    case "share":
      return <ShareSection title={block.title} page={page} />;
    case "hero":
      return (
        <section className="grid items-center gap-8 py-6 md:grid-cols-2">
          <div className="space-y-5"><h2 className="headline text-5xl text-balance sm:text-6xl">{block.title}</h2>{block.text && <p className="text-lg text-muted">{block.text}</p>}<ButtonLink {...block} /></div>
          {block.image && <Picture image={block.image} priority />}
        </section>
      );
    case "banners":
      return <Banners />;
    case "articles":
      return <Articles title={block.title} count={block.count} />;
    case "faqs":
      return <Faqs title={block.title} topic={block.topic} />;
    case "newsletter":
      return (
        <section className={`space-y-4 card p-5 text-left ${READING}`}>
          <Title>{block.title}</Title>
          {block.text && <p className="text-muted">{block.text}</p>}
          <ActionForm action={signUp} submitLabel="Sign up"><FormField label="Email" name="email" type="email" required autoComplete="email" /><FormCheckbox name="consent" required label="Send me the Healtheasy newsletter. I can stop it at any time." /></ActionForm>
        </section>
      );
    case "enquiry": {
      const form = (
        <section className={`relative space-y-4 card p-5 text-left ${READING}`}>
          <Title>{block.title}</Title>
          {block.text && <p className="text-muted">{block.text}</p>}
          <EnquiryForm kind={block.kind} />
        </section>
      );
      if (!block.image) return form;
      // The picture only decorates. The form keeps its own solid background, so it stays readable on any picture.
      return <div className="relative overflow-hidden rounded-2xl p-4 sm:p-10"><Picture image={{ ...block.image, alt: "" }} className="absolute inset-0 size-full! max-w-none! rounded-none! object-cover" />{form}</div>;
    }
    case "products":
      return <Products {...block} preview={preview} />;
    case "categories":
      return <Categories {...block} preview={preview} />;
  }
}

/** Sections of a page, one below the other. `first` means that nothing stands above them. */
export function BlockList({ page, blocks = page.blocks, preview, first = false }: { page: PageContent; blocks?: Block[]; preview: boolean; first?: boolean }) {
  const headings = outline(blocks);
  const entries = headings.filter((entry) => entry !== null);
  return blocks.map((block, index) => (
    <Section key={index} look={block.look} id={headings[index]?.id} first={first && index === 0}>
      <BlockView block={block} page={page} entries={entries} preview={preview} />
    </Section>
  ));
}

export function ContentPage({ page, preview = false }: { page: PageContent; preview?: boolean }) {
  // A large opening section already shows the title of the home page.
  const showTitle = page.kind !== "HOME" || page.blocks[0]?.type !== "hero";
  return (
    <article>
      {!preview && pageEntries(page).map((entry, index) => <JsonLd key={index} data={entry} />)}
      <header className="space-y-8">
        <h1 className={showTitle ? "headline text-4xl text-balance sm:text-6xl" : "sr-only"}>{page.title}</h1>
        {page.kind === "ARTICLE" && page.publishedAt && <p className="text-muted">{formatDate(page.publishedAt)}</p>}
        {page.cover && <Picture image={page.cover} priority />}
      </header>
      <BlockList page={page} preview={preview} first={!showTitle && !page.cover} />
    </article>
  );
}
