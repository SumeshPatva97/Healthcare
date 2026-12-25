import Link from "next/link";
import type { ReactNode } from "react";
import { signUp } from "@/app/newsletter/actions";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/server";
import { loadCategories } from "@/lib/catalogue-public";
import { loadLayout, type PageContent } from "@/lib/content";
import { formatDate } from "@/lib/labels";
import { EnquiryForm } from "./enquiry-form";
import { FormattedText } from "./formatted-text";
import { Picture } from "./picture";
import { ProductGrid } from "./product-card";
import { ActionForm, FormCheckbox, FormField } from "./ui/action-form";

type Block = components["schemas"]["ContentBlock"];
const READING = "max-w-2xl";
const linkButton = "inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover";

const Title = ({ children }: { children: ReactNode }) => children && <h2 className="text-2xl font-extrabold tracking-tight">{children}</h2>;
const ButtonLink = ({ linkLabel, href }: { linkLabel: string | null; href: string | null }) => linkLabel && href && <Link href={href} className={linkButton}>{linkLabel}</Link>;

type HeadingLevel = "h2" | "h3";
/** Cards come one level below the title of their section, if it has one. */
const below = (title: string | null): HeadingLevel => (title ? "h3" : "h2");

export function ArticleList({ articles, heading: Heading = "h3" }: { articles: components["schemas"]["ArticleSummary"][]; heading?: HeadingLevel }) {
  return (
    <ul className="grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
      {articles.map((article) => (
        <li key={article.slug} className="relative space-y-3 rounded-2xl border border-line bg-surface p-5 hover:border-control">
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
        {chosen.map(({ id, slug, name }) => <li key={id}><Link href={`/categories/${slug}`} className="flex h-full min-h-20 items-center rounded-2xl border border-line bg-surface p-4 text-lg font-bold break-words hover:border-control">{name}</Link></li>)}
      </ul>
    </section>
  );
}

async function Faqs({ title, topic }: { title: string | null; topic: string | null }) {
  const { data } = await api.GET("/v1/store/content/faqs");
  const rows = (data?.data ?? []).filter((row) => !topic || row.topic === topic);
  if (!rows.length) return null;
  return (
    <section className={`space-y-4 ${READING}`}>
      <Title>{title}</Title>
      {rows.map((row) => (
        <details key={row.id} className="rounded-xl border border-line bg-surface p-4">
          <summary className="cursor-pointer font-semibold">{row.question}</summary>
          <p className="mt-3 whitespace-pre-line">{row.answer}</p>
        </details>
      ))}
    </section>
  );
}

async function Banners() {
  const { banners } = await loadLayout();
  if (!banners.length) return null;
  return (
    <ul className="grid gap-5 md:grid-cols-2">
      {banners.map((banner) => (
        <li key={banner.id} className="space-y-3 rounded-2xl border border-line bg-surface p-5">
          {banner.image && <Picture image={banner.image} />}
          <h2 className="text-xl font-bold">{banner.title}</h2>
          {banner.text && <p className="text-muted">{banner.text}</p>}
          <ButtonLink {...banner} />
        </li>
      ))}
    </ul>
  );
}

function BlockView({ block, preview }: { block: Block; preview: boolean }) {
  switch (block.type) {
    case "heading": {
      const Heading = block.level === 2 ? "h2" : "h3";
      return <Heading className={`font-bold ${READING} ${block.level === 2 ? "text-2xl" : "text-xl"}`}>{block.text}</Heading>;
    }
    case "text":
      return <div className={`space-y-4 ${READING}`}>{block.text.split(/\n{2,}/).map((part, index) => <p key={index} className="whitespace-pre-line"><FormattedText text={part} /></p>)}</div>;
    case "list": {
      const List = block.numbered ? "ol" : "ul";
      return <List className={`space-y-2 pl-6 ${READING} ${block.numbered ? "list-decimal" : "list-disc"}`}>{block.items.map((item, index) => <li key={index}><FormattedText text={item} /></li>)}</List>;
    }
    case "image":
      return block.image && <figure className={READING}><Picture image={block.image} />{block.caption && <figcaption className="mt-2 text-sm text-muted">{block.caption}</figcaption>}</figure>;
    case "quote":
      return <figure className={READING}><blockquote className="text-xl font-semibold">{block.text}</blockquote>{block.by && <figcaption className="mt-2 text-muted">{block.by}</figcaption>}</figure>;
    case "callout":
      return <aside className={`space-y-3 rounded-2xl border border-line bg-raised p-5 ${READING}`}>{block.title && <p className="font-bold">{block.title}</p>}<p className="whitespace-pre-line"><FormattedText text={block.text} /></p><ButtonLink {...block} /></aside>;
    case "hero":
      return (
        <section className="grid items-center gap-8 py-6 md:grid-cols-2">
          <div className="space-y-5"><h2 className="text-4xl font-extrabold tracking-tight text-balance sm:text-5xl">{block.title}</h2>{block.text && <p className="text-lg text-muted">{block.text}</p>}<ButtonLink {...block} /></div>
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
        <section className={`space-y-4 rounded-2xl border border-line bg-surface p-5 ${READING}`}>
          <Title>{block.title}</Title>
          {block.text && <p className="text-muted">{block.text}</p>}
          <ActionForm action={signUp} submitLabel="Sign up"><FormField label="Email" name="email" type="email" required autoComplete="email" /><FormCheckbox name="consent" required label="Send me the Healtheasy newsletter. I can stop it at any time." /></ActionForm>
        </section>
      );
    case "enquiry":
      return (
        <section className={`space-y-4 rounded-2xl border border-line bg-surface p-5 ${READING}`}>
          <Title>{block.title}</Title>
          {block.text && <p className="text-muted">{block.text}</p>}
          <EnquiryForm kind={block.kind} />
        </section>
      );
    case "products":
      return <Products {...block} preview={preview} />;
    case "categories":
      return <Categories {...block} preview={preview} />;
  }
}

export function ContentPage({ page, preview = false }: { page: PageContent; preview?: boolean }) {
  // A large opening section already shows the title of the home page.
  const showTitle = page.kind !== "HOME" || page.blocks[0]?.type !== "hero";
  return (
    <article className="space-y-8">
      <h1 className={showTitle ? "text-3xl font-extrabold tracking-tight text-balance sm:text-5xl" : "sr-only"}>{page.title}</h1>
      {page.kind === "ARTICLE" && page.publishedAt && <p className="text-muted">{formatDate(page.publishedAt)}</p>}
      {page.cover && <Picture image={page.cover} priority />}
      {page.blocks.map((block, index) => <BlockView key={index} block={block} preview={preview} />)}
    </article>
  );
}
