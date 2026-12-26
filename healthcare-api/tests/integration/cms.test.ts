import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { publishScheduledPages } from "../../src/modules/cms/pages.js";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
let manager: Staff;
let writer: Staff;
beforeAll(async () => {
  manager = await h.createStaff({ role: "manager", modules: ["cms"] });
  writer = await h.createStaff({ role: "staff", modules: ["cms"] });
});
const visitor = h.client("customer");
const paragraph = (text: string) => [{ type: "text", text }];
const content = (title: string, blocks: unknown[], extra: object = {}) => ({ title, excerpt: null, seoTitle: null, seoDescription: null, seoImageId: null, canonical: null, noindex: false, schemaMarkup: null, coverId: null, blocks, ...extra });

async function createPage(kind = "PAGE") {
  const slug = `page-${randomUUID().slice(0, 8)}`;
  const { body } = await writer.client.post("/v1/admin/pages", { kind, title: "First", slug });
  return { slug, path: `/v1/admin/pages/${body.id}`, open: `/v1/store/content/pages/${slug}` };
}

describe("pages", () => {
  it("shows visitors only what was published, and can go back to an earlier version", async () => {
    const { path, open } = await createPage();
    expect((await manager.client.post(`${path}/publish`, { number: 1 })).status).toBe(409);
    expect((await writer.client.put(path, { ...content("Second", paragraph("Hello")), basedOn: 1 })).body.latest.number).toBe(2);
    expect((await visitor.get(open)).status).toBe(404);
    expect((await writer.client.post(`${path}/publish`, { number: 2 })).status).toBe(403);
    expect((await manager.client.post(`${path}/publish`, { number: 2 })).body).toMatchObject({ status: "PUBLISHED", publishedNumber: 2 });
    expect((await visitor.get(open)).body).toMatchObject({ title: "Second", blocks: [{ type: "text", text: "Hello" }] });

    await writer.client.put(path, { ...content("Third", paragraph("Not ready")), basedOn: 2 });
    expect((await visitor.get(open)).body.title).toBe("Second");
    expect((await writer.client.put(path, { ...content("Late", paragraph("x")), basedOn: 2 })).status).toBe(409);
    expect((await writer.client.post(`${path}/restore-version`, { number: 2 })).body).toMatchObject({ hasNewerDraft: true, latest: { number: 4, title: "Second" } });
    expect((await manager.client.post(`${path}/unpublish`)).body.status).toBe("DRAFT");
    expect((await visitor.get(open)).status).toBe(404);
  });

  it("publishes a scheduled version when its time comes, and not after it was cancelled", async () => {
    const [kept, cancelled] = [await createPage("ARTICLE"), await createPage("ARTICLE")];
    const at = new Date(Date.now() + 60_000).toISOString();
    for (const { path } of [kept, cancelled]) {
      await writer.client.put(path, { ...content("Soon", paragraph("News")), basedOn: 1 });
      expect((await manager.client.post(`${path}/schedule`, { number: 2, at: "2020-01-01T00:00:00Z" })).status).toBe(400);
      expect((await manager.client.post(`${path}/schedule`, { number: 2, at })).body).toMatchObject({ status: "SCHEDULED", scheduledNumber: 2 });
    }
    // A later draft must not slip into the version that was scheduled.
    await writer.client.put(kept.path, { ...content("Later draft", paragraph("Wrong")), basedOn: 2 });
    await manager.client.post(`${cancelled.path}/schedule`, { number: 2, at: null });
    await publishScheduledPages(db);
    expect((await visitor.get(kept.open)).status).toBe(404);
    const later = new Date(Date.now() + 61_000);
    await Promise.all([publishScheduledPages(db, later), publishScheduledPages(db, later)]);
    expect((await visitor.get(kept.open)).body.title).toBe("Soon");
    expect((await visitor.get(cancelled.open)).status).toBe(404);
    const slugs = (await visitor.get("/v1/store/content/articles")).body.data.map(({ slug }: { slug: string }) => slug);
    expect(slugs).toContain(kept.slug);
    expect(slugs).not.toContain(cancelled.slug);
    const { publicId } = await db.page.findUniqueOrThrow({ where: { slug: kept.slug } });
    expect((await h.audit(publicId)).filter(({ actorType }) => actorType === "SYSTEM")).toHaveLength(1);
  });

  it("keeps pages off addresses the website uses", async () => {
    expect((await writer.client.post("/v1/admin/pages", { kind: "PAGE", title: "Login", slug: "login" })).body.error.fields[0].path).toBe("slug");
    const { path } = await createPage();
    expect((await manager.client.put(`${path}/slug`, { slug: "account" })).status).toBe(400);
  });

  it("accepts only safe blocks and links", async () => {
    const { path } = await createPage();
    const save = async (blocks: unknown[]) => (await writer.client.put(path, { ...content("X", blocks), basedOn: 1 })).status;
    expect(await save([{ type: "html", html: "<script>alert(1)</script>" }])).toBe(400);
    expect(await save(paragraph("[Click](javascript:alert(1))"))).toBe(400);
    expect(await save(paragraph("[Click](//evil.example)"))).toBe(400);
    expect(await save([{ type: "hero", title: "Hi", text: null, linkLabel: "Go", href: "javascript:alert(1)", imageId: null }])).toBe(400);
    expect(await save([{ type: "image", imageId: randomUUID(), caption: null }])).toBe(400);
    expect(await save(paragraph("See [our story](/about-us) and **more**."))).toBe(200);
  });

  it("previews a draft only through its own link", async () => {
    const { path } = await createPage();
    await writer.client.put(path, { ...content("Draft", paragraph("Secret plan")), basedOn: 1 });
    const { url } = (await writer.client.post(`${path}/preview-link`, { number: 2 })).body;
    const query = new URL(url).searchParams;
    expect((await visitor.get(`/v1/store/content/preview?${query}`)).body.title).toBe("Draft");
    query.set("version", "1");
    expect((await visitor.get(`/v1/store/content/preview?${query}`)).status).toBe(404);
  });

  it("sends visitors on after an address changes, and never in a circle", async () => {
    const { path, slug } = await createPage();
    await writer.client.put(path, { ...content("Moved", paragraph("x")), basedOn: 1 });
    await manager.client.post(`${path}/publish`, { number: 2 });
    const [second, third] = [`${slug}-b`, `${slug}-c`];
    for (const next of [second, third]) expect((await manager.client.put(`${path}/slug`, { slug: next })).status).toBe(200);
    const target = async (from: string) => (await visitor.get(`/v1/store/content/redirect?path=/${from}`)).body.toPath;
    expect([await target(slug), await target(second)]).toEqual([`/${third}`, `/${third}`]);
    await manager.client.put(`${path}/slug`, { slug });
    expect(await target(slug)).toBeUndefined();
    expect((await manager.client.post("/v1/admin/redirects", { fromPath: `/${slug}`, toPath: `/${second}`, permanent: true })).status).toBe(400);
  });

  it("records the exact policy text a new customer agreed to", async () => {
    const terms = await db.page.findUniqueOrThrow({ where: { slug: "terms" }, include: { versions: { orderBy: { number: "desc" }, take: 1 } } });
    const basedOn = terms.versions[0]!.number;
    const path = `/v1/admin/pages/${terms.publicId}`;
    await writer.client.put(path, { ...content("Terms", paragraph("Final text")), basedOn });
    await manager.client.post(`${path}/publish`, { number: basedOn + 1 });
    expect((await manager.client.put(`${path}/slug`, { slug: "other" })).status).toBe(409);
    const email = `consent-${randomUUID()}@shop.test`;
    expect((await h.client("customer").post("/v1/store/auth/register", { email, name: "New", password: "a long test password", acceptTerms: true, marketingEmail: false })).status).toBeLessThan(300);
    const consents = await db.consent.findMany({ where: { customer: { email } } });
    expect(consents.find(({ purpose }) => purpose === "TERMS")?.version).toBe(`terms-${basedOn + 1}`);
  });
});

describe("menus, banners and popups", () => {
  it("shows what is live, and lets only publishers change it", async () => {
    const items = [{ label: "Shop", href: "/products", children: [{ label: "Proteins", href: "/categories/proteins" }] }];
    expect((await writer.client.put("/v1/admin/menus/HEADER", { items })).status).toBe(403);
    expect((await manager.client.put("/v1/admin/menus/HEADER", { items })).status).toBe(200);
    const banner = (title: string, extra: object) => ({ title, text: null, linkLabel: null, href: null, imageId: null, position: 0, published: true, startsAt: null, endsAt: null, ...extra });
    expect((await writer.client.post("/v1/admin/banners", banner("A", {}))).status).toBe(403);
    const draft = await writer.client.post("/v1/admin/banners", banner("Draft", { published: false }));
    expect(draft.status).toBe(201);
    await manager.client.post("/v1/admin/banners", banner("Live", {}));
    await manager.client.post("/v1/admin/banners", banner("Over", { endsAt: "2020-01-01T00:00:00Z" }));
    await manager.client.post("/v1/admin/banners", banner("Later", { startsAt: "2090-01-01T00:00:00Z" }));
    expect((await manager.client.post("/v1/admin/banners", banner("Half", { href: "/x" }))).body.error.fields[0].path).toBe("linkLabel");
    const layout = (await visitor.get("/v1/store/content/layout")).body;
    expect(layout.header).toEqual(items);
    expect(layout.banners.map(({ title }: { title: string }) => title)).toEqual(["Live"]);
  });
});

describe("newsletter", () => {
  it("adds an address only after it was confirmed, and gives nothing away", async () => {
    const email = `news-${randomUUID()}@shop.test`;
    const client = h.client("customer");
    expect((await client.post("/v1/store/newsletter", { email, consent: false })).status).toBe(400);
    expect((await client.post("/v1/store/newsletter", { email, consent: true })).status).toBe(202);
    const [confirm, stop] = [...h.lastEmailTo(email)!.text.matchAll(/token=(\S+)/g)].map(([, token]) => token!);
    const status = async () => (await db.newsletterSubscriber.findUniqueOrThrow({ where: { email } })).status;
    expect((await client.post("/v1/store/newsletter/confirm", { token: stop })).status).toBe(400);
    expect(await status()).toBe("PENDING");
    expect((await client.post("/v1/store/newsletter/confirm", { token: confirm })).status).toBe(204);
    expect(await status()).toBe("CONFIRMED");
    const sent = h.emails.length;
    expect((await client.post("/v1/store/newsletter", { email, consent: true })).status).toBe(202);
    expect(h.emails).toHaveLength(sent);
    expect((await client.post("/v1/store/newsletter/unsubscribe", { token: stop })).status).toBe(204);
    expect(await status()).toBe("UNSUBSCRIBED");
  });
});
