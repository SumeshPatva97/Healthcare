import { ArrowRight, BadgeCheck, CalendarClock, MapPin, PackageOpen, ReceiptIndianRupee, Star } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { Art } from "@/components/art";
import { JsonLd } from "@/components/catalogue/json-ld";
import { ArticleList, BlockList } from "@/components/content-blocks";
import { GlassFloatingPanel, GlassSection } from "@/components/glass";
import { LinkButton } from "@/components/link-button";
import { MotionButton } from "@/components/motion/motion-button";
import { Tilt } from "@/components/motion/tilt";
import { Picture } from "@/components/picture";
import { ProductGrid } from "@/components/product-card";
import { artFor, type ArtName } from "@/lib/art";
import type { PageContent } from "@/lib/content";
import { pageEntries } from "@/lib/content-seo";
import type { HomeData } from "@/lib/home-data";
import { formatDate } from "@/lib/labels";
import { Journey } from "./journey";

const MoreLink = ({ href, children }: { href: string; children: ReactNode }) => (
  <Link href={href} className="group inline-flex min-h-11 items-center gap-2 font-semibold text-accent-text">{children}<ArrowRight aria-hidden className="size-5 transition-transform group-hover:translate-x-1" /></Link>
);

type Opening = { title: string; text: string | null; linkLabel: string | null; href: string | null; image: PageContent["cover"] };
const OPENING: Opening = {
  title: "Everyday health, clearly explained.",
  text: "Nutrition, supplements and Ayurvedic products, with their ingredients, prices and origin in plain view.",
  linkLabel: "See all products", href: "/products", image: null,
};

function Hero({ title, text, linkLabel, href, image, explore }: Opening & { /** Whether the categories follow. */ explore: boolean }) {
  return (
    <section className={`wrap relative flex min-h-[calc(100svh-6rem)] flex-col justify-end pb-10 md:min-h-svh md:justify-center md:pt-44 md:pb-24 ${image ? "pt-8" : "pt-72"}`}>
      {image ? <Picture image={image} priority className="mb-8 md:absolute md:top-1/2 md:right-10 md:mb-0 md:w-[44%] md:-translate-y-1/2" /> : (
        // Until the scene is ready, and instead of it on devices without 3D.
        // eslint-disable-next-line @next/next/no-img-element
        <img src="/images/scenes/opening.webp" alt="" width={800} height={800} fetchPriority="high" className="pointer-events-none absolute inset-x-0 -top-10 mx-auto w-[min(92vw,46svh)] transition-opacity duration-700 group-data-live/journey:opacity-0 md:inset-x-auto md:top-1/2 md:right-[2vw] md:w-[min(48vw,88svh)] md:-translate-y-1/2" />
      )}
      <div className="relative max-w-xl space-y-6 md:max-w-[46%]">
        <p className="eyebrow">Nutrition, wellness and Ayurveda</p>
        <h1 className="headline text-5xl text-balance sm:text-7xl xl:text-8xl">{title}</h1>
        {text && <p className="max-w-md text-lg text-muted">{text}</p>}
        <div className="flex flex-wrap gap-3">
          {linkLabel && href && <LinkButton href={href}>{linkLabel}</LinkButton>}
          {explore && <LinkButton href="#categories" variant="secondary">Explore by need</LinkButton>}
        </div>
      </div>
      <div className="relative mt-8 flex flex-wrap items-center gap-4 text-sm text-muted md:absolute md:right-10 md:bottom-10 md:mt-0">
        <MotionButton />
        {!image && <p>The jar is an illustration, not a product.</p>}
      </div>
    </section>
  );
}

function Categories({ categories }: Pick<HomeData, "categories">) {
  if (!categories.length) return null;
  return (
    <div data-scene="0" id="categories">
      <GlassSection id="categories-title" eyebrow="Wellness universe" title="Where would you like to start?" more={<MoreLink href="/products">All products</MoreLink>}>
        <ul className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
          {categories.map(({ name, slug, count }) => (
            <li key={slug} data-reveal>
              <Tilt className="h-full">
                <Link href={`/categories/${slug}`} className="card group flex h-full flex-col overflow-hidden p-4 transition-colors hover:border-gold sm:p-6">
                  <Art name={artFor(slug)} className="mx-auto aspect-square w-full max-w-60 object-contain transition-transform duration-500 group-hover:-translate-y-2 group-hover:scale-105" />
                  <h3 className="headline mt-auto pt-4 text-2xl break-words sm:text-3xl">{name}</h3>
                  <p className="mt-1 text-sm text-muted">{count} {count === 1 ? "product" : "products"}</p>
                </Link>
              </Tilt>
            </li>
          ))}
        </ul>
      </GlassSection>
    </div>
  );
}

function Step({ scene, side, art, eyebrow, title, children }: { /** Its place in posesFor. */ scene: number; side: "left" | "right"; art: ArtName; eyebrow: string; title: string; children: ReactNode }) {
  return (
    <section data-scene={scene} className={`wrap relative flex min-h-[115svh] items-end pb-[10svh] md:items-center md:pb-0 ${side === "right" ? "md:justify-end" : ""}`}>
      <Art name={art} className={`pointer-events-none absolute top-[10svh] left-1/2 w-[min(80vw,42svh)] -translate-x-1/2 group-data-live/journey:invisible md:top-1/2 md:w-[36vw] md:-translate-y-1/2 ${side === "right" ? "md:left-[27%]" : "md:left-[73%]"}`} />
      <GlassFloatingPanel className="max-w-lg space-y-4">
        <p className="eyebrow">{eyebrow}</p>
        <h2 className="headline text-4xl text-balance sm:text-5xl">{title}</h2>
        {children}
      </GlassFloatingPanel>
    </section>
  );
}

function Story({ ingredients }: Pick<HomeData, "ingredients">) {
  return (
    <>
      <Step scene={1} side="right" art="jar" eyebrow="Before you buy" title="Read the label first.">
        <p className="text-lg text-muted">What a product&rsquo;s label says is written on its page as text: how to use it, warnings, allergens, net quantity and who made it. You do not have to zoom into a photo.</p>
      </Step>
      <Step scene={2} side="left" art="leaves" eyebrow="What is inside" title="Every listed ingredient, by name.">
        <p className="text-lg text-muted">{ingredients.length ? "Some of what you will find in our products right now:" : "Each product page lists its ingredients, with their quantities where the label gives them."}</p>
        {ingredients.length > 0 && <ul className="flex flex-wrap gap-2">{ingredients.slice(0, 6).map(({ name }) => <li key={name} className="rounded-full border border-gold/60 px-3 py-1">{name}</li>)}</ul>}
      </Step>
      <Step scene={3} side="right" art="capsules" eyebrow="Before it is sent" title="Not close to its expiry date.">
        <p className="text-lg text-muted">We keep the expiry date of every batch. A batch goes out of sale before that date, with time left for you to use the product.</p>
        <p><LinkButton href="/products?inStock=true">See what is in stock</LinkButton></p>
      </Step>
    </>
  );
}

function Ingredients({ ingredients }: Pick<HomeData, "ingredients">) {
  if (!ingredients.length) return null;
  return (
    <GlassSection id="ingredients" eyebrow="Ingredients" title="Follow an ingredient to its product." intro="These names come straight from the products in our store.">
      <div className="grid items-center gap-8 lg:grid-cols-[minmax(0,2fr)_minmax(0,3fr)]">
        <div data-parallax className="hidden lg:block"><Art name="mortar" className="mx-auto w-full max-w-md" /></div>
        <ul className="grid gap-3 sm:grid-cols-2">
          {ingredients.map(({ name, products }) => (
            <li key={name} data-reveal className="card p-5">
              <h3 className="headline text-2xl break-words">{name}</h3>
              <p className="mt-1 text-sm text-muted">Listed in</p>
              <ul>{products.slice(0, 2).map((product) => <li key={product.slug}><Link href={`/products/${product.slug}`} className="inline-flex min-h-11 items-center font-semibold text-accent-text underline-offset-4 hover:underline">{product.name}</Link></li>)}</ul>
            </li>
          ))}
        </ul>
      </div>
    </GlassSection>
  );
}

const Showcase = ({ products }: Pick<HomeData, "products">) =>
  products.length > 0 && (
    <GlassSection id="new" eyebrow="Just arrived" title="New in the store" more={<MoreLink href="/products">All products</MoreLink>}>
      <ProductGrid products={products} morph />
    </GlassSection>
  );

const Brands = ({ brands }: Pick<HomeData, "brands">) =>
  brands.length > 0 && (
    <GlassSection id="brands" eyebrow="Brands" title="Made by names you can look up" more={<MoreLink href="/brands">All brands</MoreLink>}>
      <ul className="divide-y divide-line border-y border-line">
        {brands.slice(0, 8).map(({ name, value, count }) => (
          <li key={value} data-reveal>
            <Link href={`/brands/${value}`} className="group flex flex-wrap items-baseline justify-between gap-x-6 py-5 transition-colors hover:text-accent-text">
              <span className="headline text-4xl break-words transition-transform duration-300 group-hover:translate-x-3 sm:text-6xl">{name}</span>
              <span className="text-muted">{count} {count === 1 ? "product" : "products"}</span>
            </Link>
          </li>
        ))}
      </ul>
    </GlassSection>
  );

/** What the shop does, and only that. Certificates belong here once there are papers for them. */
const PROMISES = [
  { icon: BadgeCheck, title: "Checked before it is sold", text: "A product goes on sale only after its label details and documents have been reviewed." },
  { icon: CalendarClock, title: "Batches we can follow", text: "Every pack belongs to a batch. If one is recalled, we can stop it and find the orders." },
  { icon: ReceiptIndianRupee, title: "Clear prices", text: "You see the MRP, what you pay and the GST before you order, and again on the invoice." },
  { icon: MapPin, title: "Delivery, checked early", text: "Enter your PIN code on a product to find out whether we deliver to you." },
  { icon: PackageOpen, title: "If something is wrong", text: "You can return products that arrive damaged, wrong, defective or expired." },
  { icon: Star, title: "Reviews from buyers", text: "Only customers who received a product can review it." },
];

const Trust = () => (
  <GlassSection id="trust" eyebrow="How we work" title="Trust is in the details" intro={<>Something not right? <Link href="/complaints" className="font-semibold text-accent-text underline underline-offset-4">Tell us</Link>, also without an account.</>}>
    <ul className="grid gap-4 sm:grid-cols-2 sm:gap-6 lg:grid-cols-3">
      {PROMISES.map(({ icon: Icon, title, text }) => (
        <li key={title} data-reveal className="card space-y-3 p-6">
          <Icon aria-hidden className="size-8 text-gold" strokeWidth={1.5} />
          <h3 className="text-lg font-bold">{title}</h3>
          <p className="text-muted">{text}</p>
        </li>
      ))}
    </ul>
  </GlassSection>
);

const Voices = ({ voices }: Pick<HomeData, "voices">) =>
  voices.length > 0 && (
    <GlassSection id="voices" eyebrow="Reviews" title="What customers say">
      <ul className="grid gap-4 sm:gap-6 lg:grid-cols-3">
        {voices.map(({ id, rating, text, authorName, createdAt, product }) => (
          <li key={id} data-reveal className="card p-6">
            <figure className="flex h-full flex-col gap-4">
              <p className="flex items-center gap-2 font-semibold"><Star aria-hidden className="size-5 fill-current text-gold" />{rating} out of 5</p>
              <blockquote className="line-clamp-6 text-lg break-words whitespace-pre-line">{text}</blockquote>
              <figcaption className="mt-auto text-sm break-words text-muted">{authorName}, {formatDate(createdAt)}, about <Link href={`/products/${product.slug}`} className="font-semibold text-accent-text underline underline-offset-4">{product.name}</Link></figcaption>
            </figure>
          </li>
        ))}
      </ul>
    </GlassSection>
  );

const Journal = ({ articles }: Pick<HomeData, "articles">) =>
  articles.length > 0 && (
    <GlassSection id="journal" eyebrow="Wellness journal" title="Worth reading" more={<MoreLink href="/articles">All articles</MoreLink>}>
      <ArticleList articles={articles} />
    </GlassSection>
  );

const Closing = () => (
  <section aria-labelledby="closing" className="relative overflow-hidden">
    <div className="wrap grid items-center gap-6 py-20 sm:py-32 md:grid-cols-2">
      <div className="space-y-6">
        <h2 id="closing" className="headline text-5xl text-balance sm:text-7xl">Take your time. Read. Then choose.</h2>
        <div className="flex flex-wrap gap-3"><LinkButton href="/products">See all products</LinkButton><LinkButton href="/account/business" variant="secondary" prefetch={false}>Buy for a business</LinkButton></div>
      </div>
      <div data-parallax><Art name="stones" className="mx-auto w-full max-w-md" /></div>
    </div>
  </section>
);

/**
 * The homepage. The opening and further sections come from the page "home" in the admin panel when there is one.
 * A section written there replaces the automatic one of the same kind.
 */
export function Home({ page, data, preview = false }: { page: PageContent | null; data: HomeData; preview?: boolean }) {
  const [first, ...others] = page?.blocks ?? [];
  // The title "Home" is a name for staff, so without a hero our own opening stays.
  const opening: Opening = { ...(first?.type === "hero" ? first : OPENING) };
  opening.image ??= page?.cover ?? null;
  const blocks = first && first.type !== "hero" ? [first, ...others] : others;
  const written = new Set(blocks.map(({ type }) => type));
  const explore = data.categories.length > 0 && !written.has("categories");
  return (
    <div data-wide className="md:-mt-32">
      {page && !preview && pageEntries(page).map((entry, index) => <JsonLd key={index} data={entry} />)}
      {/* A picture chosen in the admin panel takes the place of the jar, which then starts one section later. */}
      {opening.image && <Hero {...opening} explore={explore} />}
      <Journey still={preview}>
        {!opening.image && <Hero {...opening} explore={explore} />}
        {explore && <Categories {...data} />}
        <Story {...data} />
      </Journey>
      <Ingredients {...data} />
      {!written.has("products") && <Showcase {...data} />}
      {page && blocks.length > 0 && <div className="wrap py-8"><BlockList page={page} blocks={blocks} preview={preview} /></div>}
      <Brands {...data} />
      <Trust />
      <Voices {...data} />
      {!written.has("articles") && <Journal {...data} />}
      <Closing />
    </div>
  );
}
