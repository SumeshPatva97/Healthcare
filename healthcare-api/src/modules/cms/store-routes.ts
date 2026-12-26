import { dateTime, email, listOf, orNull, pageOf, pageQuery, slug } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { safeEqual } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { found } from "../access/actor.js";
import { receiveLead } from "../leads/leads.js";
import { imageView, showImage } from "../media/routes.js";
import { policyVersion } from "../privacy/consents.js";
import { readSetting } from "../settings/settings.js";
import { draftKey, showDraft, type Draft } from "./drafts.js";
import { contentView, pagePath, previewQuery, showContent } from "./pages.js";
import { bannerView, faqView, liveNow, loadMenu, menuItems, popupView, showBanner, showFaq, showPopup } from "./site-routes.js";

const visibleBanner = bannerView.pick({ id: true, title: true, text: true, linkLabel: true, href: true, image: true }).openapi("StoreBanner");
const visiblePopup = popupView.pick({ id: true, title: true, text: true, linkLabel: true, href: true }).openapi("StorePopup");
const articleView = z
  .object({ slug: z.string(), path: z.string(), title: z.string(), excerpt: z.string().nullable(), cover: orNull(imageView), publishedAt: dateTime })
  .openapi("ArticleSummary");
const CONFIRM_MS = 3 * 86_400_000;
const STOP_MS = 3650 * 86_400_000;

export function contentRoutes(services: Services): RouteDefinition[] {
  const { db, keys, config, rateLimiter, messenger, background } = services;
  const open = { kind: "public" } as const;
  const published = { archivedAt: null, publishedVersionId: { not: null } } as const;

  const token = (purpose: "newsletter-confirm" | "newsletter-stop", address: string, expires: number) =>
    [Buffer.from(address).toString("base64url"), expires, keys.sign(purpose, `${address}:${expires}`)].join(".");
  const readToken = (purpose: "newsletter-confirm" | "newsletter-stop", value: string): string => {
    const [encoded = "", expires = "", signature = ""] = value.split(".");
    const address = Buffer.from(encoded, "base64url").toString();
    if (!safeEqual(signature, keys.sign(purpose, `${address}:${expires}`)) || Number(expires) < Date.now()) {
      throw new AppError("VALIDATION_FAILED", "This link is not valid or has expired.");
    }
    return address;
  };
  const tokenBody = z.object({ token: z.string().max(600) });

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/content/layout",
      summary: "Menus, banners and popup for every page",
      access: open,
      remember: true,
      responses: {
        200: {
          description: "What is live now",
          schema: z.object({ header: menuItems, footer: menuItems, banners: z.array(visibleBanner), popup: orNull(visiblePopup) }).openapi("SiteLayout"),
        },
      },
      async handler() {
        const [header, footer, banners, popup] = await Promise.all([
          loadMenu(db, "HEADER"),
          loadMenu(db, "FOOTER"),
          db.banner.findMany({ where: liveNow(), include: { asset: true }, orderBy: [{ position: "asc" }, { id: "asc" }], take: 10 }),
          db.popup.findFirst({ where: liveNow(), orderBy: { id: "desc" } }),
        ]);
        return { header, footer, banners: banners.map(showBanner), popup: popup && showPopup(popup) };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/content/pages/{slug}",
      summary: "A published page, policy or article. The home page is \"home\".",
      access: open,
      remember: true,
      params: z.object({ slug }),
      responses: { 200: { description: "The page", schema: contentView } },
      async handler({ params }) {
        const page = await db.page.findFirst({ where: { slug: params.slug, ...published }, include: { publishedVersion: { include: { cover: true, seoImage: true } } } });
        return showContent(db, found(page, "page"), found(page?.publishedVersion, "page"));
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/content/preview",
      summary: "One version of a page, through a preview link",
      access: open,
      query: previewQuery,
      responses: { 200: { description: "The page as it would look", schema: contentView } },
      async handler({ query }) {
        const { page: id, version: number, expires, signature } = query;
        if (expires < Date.now() || !safeEqual(signature, keys.sign("page-preview", `${id}:${number}:${expires}`))) throw new AppError("NOT_FOUND", "This preview link has expired. Create a new one.");
        const version = found(await db.pageVersion.findFirst({ where: { number, page: { publicId: id } }, include: { page: true, cover: true, seoImage: true } }), "page");
        return showContent(db, version.page, version);
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/content/draft-preview",
      summary: "What someone is writing at this moment, for the live preview in the admin panel",
      access: open,
      query: z.object({ draft: z.string().length(64) }),
      responses: { 200: { description: "The page as it would look", schema: contentView } },
      async handler({ query }) {
        const kept = await services.drafts.get(draftKey(query.draft));
        if (!kept) throw new AppError("NOT_FOUND", "This preview has ended. Open the page in the admin panel again.");
        return showDraft(db, JSON.parse(kept) as Draft);
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/content/articles",
      summary: "Published articles",
      access: open,
      remember: true,
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize }),
      responses: { 200: { description: "Latest first", schema: listOf(articleView) } },
      async handler({ query }) {
        const where = { kind: "ARTICLE", ...published } as const;
        const [rows, total] = await Promise.all([
          db.page.findMany({ where, include: { publishedVersion: { include: { cover: true } } }, orderBy: [{ publishedAt: "desc" }, { id: "desc" }], ...pageOf(query) }),
          db.page.count({ where }),
        ]);
        return {
          data: rows.flatMap((row) =>
            row.publishedVersion && row.publishedAt
              ? [{ slug: row.slug, path: pagePath(row), title: row.publishedVersion.title, excerpt: row.publishedVersion.excerpt, cover: row.publishedVersion.cover && showImage(row.publishedVersion.cover), publishedAt: row.publishedAt.toISOString() }]
              : [],
          ),
          meta: { page: query.page, pageSize: query.pageSize, total },
        };
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/content/faqs",
      summary: "Published questions and answers",
      access: open,
      remember: true,
      responses: { 200: { description: "By topic", schema: z.object({ data: z.array(faqView.pick({ id: true, topic: true, question: true, answer: true }).openapi("StoreFaq")) }) } },
      handler: async () => ({ data: (await db.faq.findMany({ where: { published: true }, orderBy: [{ topic: "asc" }, { position: "asc" }, { id: "asc" }] })).map(showFaq) }),
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/content/redirect",
      summary: "Where an old address should lead",
      access: open,
      query: z.object({ path: z.string().max(300) }),
      responses: { 200: { description: "The new address", schema: z.object({ toPath: z.string(), permanent: z.boolean() }) } },
      handler: async ({ query }) => found(await db.redirect.findUnique({ where: { fromPath: query.path } }), "page"),
    }),

    defineRoute({
      method: "post",
      path: "/v1/store/newsletter",
      summary: "Sign up for the newsletter. The address must be confirmed from an email.",
      access: open,
      rateLimit: { limit: 10, windowSeconds: 3600 },
      body: z.object({ email, consent: z.literal(true, "Tick the box to agree.") }),
      responses: { 202: { description: "The same answer whether or not the address was already signed up" } },
      handler({ body }) {
        background(async () => {
          if (!(await rateLimiter.allow(`newsletter:${body.email}`, 3, 86_400))) return;
          const row = await db.newsletterSubscriber.findUnique({ where: { email: body.email } });
          if (row?.status === "CONFIRMED") return;
          const data = { status: "PENDING" as const, consentVersion: await policyVersion(db, "MARKETING_EMAIL") };
          await db.newsletterSubscriber.upsert({ where: { email: body.email }, create: { email: body.email, ...data }, update: data });
          await messenger.email({
            to: body.email,
            subject: "Confirm your newsletter sign-up",
            text: `Open this link within 3 days to receive the Healtheasy newsletter:\n${config.storefrontOrigin}/newsletter/confirm?token=${token("newsletter-confirm", body.email, Date.now() + CONFIRM_MS)}\n\nIf you did not ask for this, ignore this email. To stop the newsletter later, open:\n${config.storefrontOrigin}/newsletter/unsubscribe?token=${token("newsletter-stop", body.email, Date.now() + STOP_MS)}`,
          });
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/newsletter/confirm",
      summary: "Confirm a newsletter sign-up",
      access: open,
      rateLimit: { limit: 30, windowSeconds: 3600 },
      body: tokenBody,
      responses: { 204: { description: "Confirmed" } },
      async handler({ body }) {
        const address = readToken("newsletter-confirm", body.token);
        await busyTransaction(db, async (tx) => {
          const { count } = await tx.newsletterSubscriber.updateMany({ where: { email: address, status: "PENDING" }, data: { status: "CONFIRMED", confirmedAt: new Date() } });
          if (count && (await readSetting(tx, "leads")).fromNewsletter) await receiveLead(tx, { source: "NEWSLETTER", name: address, email: address, phone: null });
        });
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/newsletter/unsubscribe",
      summary: "Stop the newsletter, through the link in every issue",
      access: open,
      rateLimit: { limit: 30, windowSeconds: 3600 },
      body: tokenBody,
      responses: { 204: { description: "Stopped" } },
      async handler({ body }) {
        const address = readToken("newsletter-stop", body.token);
        await db.newsletterSubscriber.updateMany({ where: { email: address }, data: { status: "UNSUBSCRIBED" } });
      },
    }),
  ];
}
