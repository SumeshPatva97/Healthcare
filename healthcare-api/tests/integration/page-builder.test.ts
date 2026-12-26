import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { createHarness } from "./support/harness.js";

const h = createHarness();
afterAll(h.close);
const { db } = h;
type Staff = Awaited<ReturnType<typeof h.createStaff>>;
let manager: Staff;
let writer: Staff;
let picture: { publicId: string; url: string };
beforeAll(async () => {
  manager = await h.createStaff({ role: "manager", modules: ["cms"] });
  writer = await h.createStaff({ role: "staff", modules: ["cms"] });
  picture = await db.mediaAsset.create({ data: { storageKey: randomUUID(), url: "https://media.test/one", fileName: "one.webp", mimeType: "image/webp", sizeBytes: 1, width: 10, height: 10, alt: "A picture" } });
});
const visitor = h.client("customer");
const seo = { seoTitle: null, seoDescription: null, seoImageId: null, canonical: null, noindex: false, schemaMarkup: null };
const content = (title: string, blocks: unknown[], extra: object = {}) => ({ title, excerpt: null, ...seo, coverId: null, blocks, ...extra });
const words = [{ type: "text", text: "Hello" }];
const none = { linkLabel: null, href: null };

async function createPage(kind = "ARTICLE") {
  const slug = `built-${randomUUID().slice(0, 8)}`;
  const { body } = await writer.client.post("/v1/admin/pages", { kind, title: "First", slug });
  return { slug, id: body.id as string, path: `/v1/admin/pages/${body.id}`, open: `/v1/store/content/pages/${slug}` };
}
async function publish(path: string, body: object, basedOn = 1) {
  expect((await writer.client.put(path, { ...body, basedOn })).status).toBe(200);
  expect((await manager.client.post(`${path}/publish`, { number: basedOn + 1 })).status).toBe(200);
}

describe("sections", () => {
  it("saves every new kind and shows it with its pictures", async () => {
    const imageId = picture.publicId;
    const blocks = [
      { type: "heading", text: "Whey", accent: "in plain words", level: 2, look: { background: "TINT", align: "CENTER", space: "LARGE" } },
      { type: "image", imageId, caption: null, size: "FULL" },
      { type: "callout", title: null, text: "Careful", ...none, tone: "WARNING" },
      { type: "split", title: null, text: "Beside **it**", imageId, side: "LEFT", ...none },
      { type: "points", title: "Steps", marker: "NUMBER", columns: 2, items: [{ title: "One", text: null }] },
      { type: "cards", title: null, columns: 3, items: [{ tag: "New", title: "Card", text: null, imageId, ...none }, { tag: null, title: "Plain", text: null, imageId: null, ...none }] },
      { type: "table", title: null, columns: ["", "B"], rows: [["1", ""]], highlight: 1, note: null },
      { type: "prosCons", title: null, pros: ["Good"], cons: ["Bad"] },
      { type: "questions", title: null, items: [{ question: "Why?", answer: "Because" }] },
      { type: "action", title: "Shop", text: null, linkLabel: "Open", href: "/products", secondLabel: null, secondHref: null },
      { type: "author", name: "A writer", role: null, text: null, imageId },
      { type: "enquiry", title: null, text: null, kind: "CONTACT", imageId },
      { type: "contents", title: null },
      { type: "share", title: null },
    ];
    const { path, open } = await createPage();
    await publish(path, content("Built", blocks));
    const shown = (await visitor.get(open)).body.blocks;
    expect(shown).toHaveLength(blocks.length);
    expect(shown[0]).toEqual(blocks[0]);
    for (const block of [shown[1], shown[3], shown[5].items[0], shown[10], shown[11]]) expect(block.image).toMatchObject({ url: picture.url, alt: "A picture" });
    expect(shown[5].items[1].image).toBeNull();
    // What the editor gets back can be saved again.
    expect((await writer.client.put(path, { ...content("Again", shown), basedOn: 2 })).status).toBe(200);
  });

  it("shows sections that were saved before the new choices existed", async () => {
    const { slug, open } = await createPage("PAGE");
    const page = await db.page.findUniqueOrThrow({ where: { slug } });
    const old = [{ type: "enquiry", title: null, text: null, kind: "CONTACT" }, { type: "heading", text: "Old", level: 2 }];
    const { id } = await db.pageVersion.create({ data: { pageId: page.id, number: 2, title: "Old", blocks: old } });
    await db.page.update({ where: { id: page.id }, data: { publishedVersionId: id, publishedAt: new Date() } });
    expect((await visitor.get(open)).body.blocks).toEqual([{ ...old[0], image: null }, old[1]]);
  });

  it("refuses what is unsafe or incomplete, and says where", async () => {
    const { path } = await createPage();
    const wrongAt = async (block: object) => {
      const { status, body } = await writer.client.put(path, { ...content("X", [block]), basedOn: 1 });
      return [status, body.error?.fields?.[0]?.path];
    };
    const card = { tag: null, title: "Card", text: null, imageId: null, ...none };
    expect(await wrongAt({ type: "cards", title: null, columns: 2, items: [card, { ...card, linkLabel: "Go", href: "javascript:alert(1)" }] })).toEqual([400, "blocks.0.items.1.href"]);
    expect(await wrongAt({ type: "cards", title: null, columns: 2, items: [{ ...card, imageId: randomUUID() }] })).toEqual([400, "blocks.0"]);
    expect(await wrongAt({ type: "questions", title: null, items: [{ question: "Q", answer: "[x](javascript:alert)" }] })).toEqual([400, "blocks.0.items.0.answer"]);
    expect(await wrongAt({ type: "table", title: null, columns: ["A", "B"], rows: [["1"]], highlight: null, note: null })).toEqual([400, "blocks.0.rows"]);
    expect(await wrongAt({ type: "table", title: null, columns: ["A", ""], rows: [["1", "2"]], highlight: null, note: null })).toEqual([400, "blocks.0.columns"]);
    expect(await wrongAt({ type: "action", title: "T", text: null, linkLabel: "Go", href: "//evil.example", secondLabel: null, secondHref: null })).toEqual([400, "blocks.0.href"]);
    expect(await wrongAt({ type: "text", text: "Hi", look: { background: "url(x)", align: "LEFT", space: "NORMAL" } })).toEqual([400, "blocks.0.look.background"]);
  });

  it("accepts a long article", async () => {
    const { path } = await createPage();
    const long = Array.from({ length: 20 }, () => ({ type: "text", text: "अ".repeat(9000) }));
    expect((await writer.client.put(path, { ...content("Long", long), basedOn: 1 })).status).toBe(200);
  });
});

describe("search engine settings", () => {
  const markup = JSON.stringify({ "@context": "https://schema.org", "@type": "FAQPage", name: "</script><script>alert(1)</script>" });
  const settings = { seoTitle: "Short", canonical: "https://original.example/post", noindex: true, schemaMarkup: `Notes <script type="application/ld+json">${markup.replaceAll("</script>", "")}</script>` };

  it("publishes them with the version they belong to, and copies them when it is restored", async () => {
    const { path, open } = await createPage();
    await publish(path, content("One", words, { ...settings, seoImageId: picture.publicId }));
    const first = (await visitor.get(open)).body;
    expect(first).toMatchObject({ canonical: settings.canonical, noindex: true, seoImage: { url: picture.url }, structuredData: [{ "@type": "FAQPage" }] });
    expect(first).not.toHaveProperty("schemaMarkup");
    await publish(path, content("Two", words), 2);
    expect((await visitor.get(open)).body).toMatchObject({ canonical: null, noindex: false, seoImage: null, structuredData: [] });
    expect((await writer.client.post(`${path}/restore-version`, { number: 2 })).body.latest).toMatchObject({ number: 4, ...settings, seoImage: { url: picture.url } });
  });

  it.each([
    ["canonical", "http://plain.example"], ["canonical", "javascript:alert(1)"], ["canonical", "//evil.example"], ["schemaMarkup", "{"], ["schemaMarkup", '{"@type":"Article"}'], ["seoImageId", randomUUID()],
  ])("refuses a wrong %s", async (field, value) => {
    const { path } = await createPage();
    const { status, body } = await writer.client.put(path, { ...content("X", words, { [field]: value }), basedOn: 1 });
    expect([status, body.error.fields[0].path]).toEqual([400, field]);
  });

  it("keeps hidden pages and copies of other pages out of the sitemap", async () => {
    const pages = await Promise.all([{}, { noindex: true }, { canonical: "https://original.example/" }].map(async (extra) => {
      const page = await createPage();
      await publish(page.path, content("Listed", words, extra));
      return page.slug;
    }));
    const own = await createPage();
    await publish(own.path, content("Own", words, { canonical: `/articles/${own.slug}` }));
    const listed = new Set((await visitor.get("/v1/store/sitemap")).body.data.map((row: { path: string }) => row.path));
    expect([...pages, own.slug].map((slug) => listed.has(`/articles/${slug}`))).toEqual([true, false, false, true]);
  });
});

describe("looking after articles", () => {
  it("copies a page into a new draft with a free address", async () => {
    const { path, slug } = await createPage();
    await publish(path, content("Original", words, { seoTitle: "Kept", canonical: "/elsewhere" }));
    const first = await writer.client.post(`${path}/duplicate`);
    expect([first.status, first.body]).toMatchObject([201, { slug: `${slug}-copy`, status: "DRAFT", kind: "ARTICLE", latest: { number: 1, title: "Copy of Original", seoTitle: "Kept", canonical: null, blocks: words } }]);
    expect((await writer.client.post(`${path}/duplicate`)).body.slug).toBe(`${slug}-copy-2`);
    expect((await h.audit(first.body.id)).map(({ action }) => action)).toEqual(["page.created"]);
  });

  it("lets only publishers change the date of an article, and never to the future", async () => {
    const { path, open } = await createPage();
    const date = "2026-03-01T04:30:00.000Z";
    expect((await writer.client.put(`${path}/article-date`, { date })).status).toBe(403);
    expect((await manager.client.put(`${path}/article-date`, { date: new Date(Date.now() + 86_400_000).toISOString() })).status).toBe(400);
    expect((await manager.client.put(`${path}/article-date`, { date })).body).toMatchObject({ status: "DRAFT", publishedAt: null, articleDate: date });
    await publish(path, content("Dated", words));
    expect((await visitor.get(open)).body.publishedAt).toBe(date);
    const page = await createPage("PAGE");
    expect((await manager.client.put(`${page.path}/article-date`, { date })).status).toBe(409);
  });

  it("filters the list by status", async () => {
    const [draft, live] = [await createPage(), await createPage()];
    await publish(live.path, content("Live", words));
    const found = async (status: string, slug: string) => (await writer.client.get(`/v1/admin/pages?status=${status}&q=${slug}`)).body.meta.total;
    expect([await found("DRAFT", draft.slug), await found("PUBLISHED", draft.slug), await found("DRAFT", live.slug), await found("PUBLISHED", live.slug), await found("SCHEDULED", live.slug)]).toEqual([1, 0, 0, 1, 0]);
  });
});

describe("live preview", () => {
  const open = (url: string) => visitor.get(`/v1/store/content/draft-preview?${new URL(url).searchParams}`);
  const typing = (title: string, blocks: unknown[]) => ({ title, excerpt: null, coverId: picture.publicId, blocks });

  it("shows what is being written without saving it, and leaves out what is not complete", async () => {
    const { path } = await createPage();
    const first = await writer.client.put(`${path}/draft-preview`, typing("Typing", [...words, { type: "heading", text: "", level: 2 }]));
    expect([first.status, first.body.incomplete]).toEqual([200, [1]]);
    expect((await open(first.body.url)).body).toMatchObject({ title: "Typing", blocks: words, noindex: true, cover: { url: picture.url } });
    const second = await writer.client.put(`${path}/draft-preview`, typing("", words));
    expect(second.body.url).toBe(first.body.url);
    expect((await open(first.body.url)).body.title).toBe("No title yet");
    expect((await writer.client.get(path)).body.versions).toHaveLength(1);
  });

  it("gives each person their own preview, which nobody can guess", async () => {
    const { path } = await createPage();
    const [one, two] = await Promise.all([writer, manager].map(({ client }) => client.put(`${path}/draft-preview`, typing("Mine", words))));
    expect(one!.body.url).not.toBe(two!.body.url);
    expect((await visitor.get(`/v1/store/content/draft-preview?draft=${"0".repeat(64)}`)).status).toBe(404);
    const reader = await h.createStaff({ role: "staff", modules: ["leads"] });
    expect((await reader.client.put(`${path}/draft-preview`, typing("X", words))).status).toBe(403);
  });
});
