import { dateTime, idParams, link, optionalText, orNull, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { MenuPlace, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { found, staffActor, uniqueField } from "../access/actor.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { imageView, showImage } from "../media/routes.js";

const menuLink = z.object({ label: text(80), href: link });
export const menuItems = z.array(menuLink.extend({ children: z.array(menuLink).max(20) })).max(12);
const menuView = z.object({ place: z.enum(MenuPlace), items: menuItems }).openapi("Menu");

export async function loadMenu(tx: Transaction, place: MenuPlace) {
  const rows = await tx.menuItem.findMany({ where: { place }, orderBy: [{ position: "asc" }, { id: "asc" }] });
  const under = (parentId: bigint | null) => rows.filter((row) => row.parentId === parentId);
  return under(null).map(({ id, label, href }) => ({ label, href, children: under(id).map((child) => ({ label: child.label, href: child.href })) }));
}

const button = { linkLabel: optionalText(60), href: z.preprocess((value) => value || null, link.nullable()) };
const shown = { published: z.boolean(), startsAt: dateTime.nullable(), endsAt: dateTime.nullable() };
type Shown = { startsAt: string | null; endsAt: string | null; linkLabel: string | null; href: string | null };
const checkShown = (value: Shown, context: z.RefinementCtx) => {
  if (value.startsAt && value.endsAt && value.endsAt <= value.startsAt) context.addIssue({ code: "custom", path: ["endsAt"], message: "The end must be after the start." });
  if (Boolean(value.linkLabel) !== Boolean(value.href)) context.addIssue({ code: "custom", path: [value.href ? "linkLabel" : "href"], message: "Fill in both the button text and its link, or neither." });
};
const position = z.number().int().min(0).max(10_000);

const bannerFields = z.object({ title: text(120), text: optionalText(300), ...button, imageId: publicId.nullable(), position, ...shown });
const popupFields = z.object({ title: text(120), text: text(500), ...button, ...shown });
const faqFields = z.object({ topic: text(80), question: text(300), answer: text(5000), position, published: z.boolean() });
export const bannerView = z.object({ ...bannerFields.shape, href: z.string().nullable(), id: publicId, image: orNull(imageView) }).openapi("Banner");
export const popupView = z.object({ ...popupFields.shape, href: z.string().nullable(), id: publicId }).openapi("Popup");
export const faqView = z.object({ ...faqFields.shape, id: publicId }).openapi("Faq");

const toDate = (value: string | null) => (value ? new Date(value) : null);
const times = <T extends { startsAt: Date | null; endsAt: Date | null }>(row: T) => ({ ...row, startsAt: row.startsAt?.toISOString() ?? null, endsAt: row.endsAt?.toISOString() ?? null });
export const showBanner = (row: Prisma.BannerGetPayload<{ include: { asset: true } }>) => ({ ...times(row), id: row.publicId, imageId: row.asset?.publicId ?? null, image: row.asset && showImage(row.asset) });
export const showPopup = (row: Prisma.PopupGetPayload<object>) => ({ ...times(row), id: row.publicId });
export const showFaq = (row: Prisma.FaqGetPayload<object>) => ({ ...row, id: row.publicId });

/** Banners and popups that visitors see at a moment. */
export const liveNow = (now = new Date()) => ({ published: true, AND: [{ OR: [{ startsAt: null }, { startsAt: { lte: now } }] }, { OR: [{ endsAt: null }, { endsAt: { gt: now } }] }] });

type Saved = { id: bigint; publicId: string; published: boolean };
type Store<Row extends Saved, Input, Data> = {
  list(tx: Transaction): Promise<Row[]>;
  find(tx: Transaction, id: string): Promise<Row | null>;
  create(tx: Transaction, data: Data): Promise<Row>;
  update(tx: Transaction, id: bigint, data: Data): Promise<Row>;
  remove(tx: Transaction, id: bigint): Promise<unknown>;
  toData(tx: Transaction, input: Input): Promise<Data> | Data;
  show(row: Row): unknown;
};

/** Banners, popups and FAQs work in the same way: whatever visitors can see is changed only by someone who may publish. */
function liveContentRoutes<Row extends Saved, Input extends { published: boolean }, Data>(
  { db }: Services,
  { name, path, input, view, store }: { name: string; path: string; input: z.ZodType<Input>; view: z.ZodType; store: Store<Row, Input, Data> },
): RouteDefinition[] {
  const assertMayPublish = (staff: StaffPrincipal, ...published: boolean[]) => {
    if (published.some(Boolean) && !staff.permissions.has("cms:approve")) {
      throw new AppError("FORBIDDEN", "Only someone who can publish may change what visitors see. Save it unpublished and ask them to publish it.");
    }
  };
  const base = `/v1/admin/${path}` as const;
  return [
    defineRoute({
      method: "get",
      path: base,
      summary: `List every ${name}`,
      access: { kind: "staff", permission: "cms:read" },
      responses: { 200: { description: "In the order they are shown", schema: z.object({ data: z.array(view) }) } },
      handler: async () => ({ data: (await store.list(db)).map(store.show) }),
    }),
    defineRoute({
      method: "post",
      path: base,
      summary: `Add a ${name}`,
      access: { kind: "staff", permission: "cms:create" },
      body: input,
      responses: { 201: { description: "Added", schema: view } },
      handler: ({ staff, body, meta }) =>
        db.$transaction(async (tx) => {
          assertMayPublish(staff, body.published);
          const row = await store.create(tx, await store.toData(tx, body));
          await writeAudit(tx, meta, { actor: staffActor(staff), action: `${name}.created`, entity: { type: name, id: row.publicId }, changes: { ...body } });
          return store.show(row);
        }),
    }),
    defineRoute({
      method: "put",
      path: `${base}/{id}`,
      summary: `Change a ${name}`,
      access: { kind: "staff", permission: "cms:update" },
      params: idParams,
      body: input,
      responses: { 200: { description: "Saved", schema: view } },
      handler: ({ staff, params, body, meta }) =>
        db.$transaction(async (tx) => {
          const before = found(await store.find(tx, params.id), name);
          assertMayPublish(staff, before.published, body.published);
          const row = await store.update(tx, before.id, await store.toData(tx, body));
          await writeAudit(tx, meta, { actor: staffActor(staff), action: `${name}.changed`, entity: { type: name, id: params.id }, changes: { ...body } });
          return store.show(row);
        }),
    }),
    defineRoute({
      method: "delete",
      path: `${base}/{id}`,
      summary: `Delete a ${name}`,
      access: { kind: "staff", permission: "cms:delete" },
      params: idParams,
      responses: { 204: { description: "Deleted" } },
      handler: ({ staff, params, meta }) =>
        db.$transaction(async (tx) => {
          const row = found(await store.find(tx, params.id), name);
          await store.remove(tx, row.id);
          await writeAudit(tx, meta, { actor: staffActor(staff), action: `${name}.deleted`, entity: { type: name, id: params.id } });
        }),
    }),
  ];
}

const redirectView = z.object({ id: publicId, fromPath: z.string(), toPath: z.string(), permanent: z.boolean(), createdAt: dateTime }).openapi("Redirect");
const localPath = z.string().trim().max(300).regex(/^\/(?![/\\])[^\s<>"\\?#]+$/, "Enter an old address on this website, such as /old-page.");

export function siteRoutes(services: Services): RouteDefinition[] {
  const { db } = services;
  const publish = { kind: "staff", permission: "cms:approve" } as const;
  const asset = { include: { asset: true } } as const;

  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/menus",
      summary: "The header and footer menus",
      access: { kind: "staff", permission: "cms:read" },
      responses: { 200: { description: "Both menus", schema: z.object({ data: z.array(menuView) }) } },
      handler: async () => ({ data: await Promise.all(Object.values(MenuPlace).map(async (place) => ({ place, items: await loadMenu(db, place) }))) }),
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/menus/{place}",
      summary: "Replace a menu. Visitors see it at once.",
      access: publish,
      params: z.object({ place: z.enum(MenuPlace) }),
      body: z.object({ items: menuItems }),
      responses: { 200: { description: "Saved", schema: menuView } },
      handler: ({ staff, params: { place }, body: { items }, meta }) =>
        db.$transaction(async (tx) => {
          const before = await loadMenu(tx, place);
          await tx.menuItem.deleteMany({ where: { place, parentId: { not: null } } });
          await tx.menuItem.deleteMany({ where: { place } });
          for (const [index, { label, href, children }] of items.entries()) {
            const parent = await tx.menuItem.create({ data: { place, label, href, position: index } });
            await tx.menuItem.createMany({ data: children.map((child, order) => ({ ...child, place, parentId: parent.id, position: order })) });
          }
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "menu.changed", entity: { type: "menu", id: place }, changes: { items: { from: before, to: items } } });
          return { place, items: await loadMenu(tx, place) };
        }),
    }),

    ...liveContentRoutes(services, {
      name: "banner",
      path: "banners",
      input: bannerFields.superRefine(checkShown),
      view: bannerView,
      store: {
        async toData(tx, { imageId, startsAt, endsAt, ...rest }): Promise<Prisma.BannerUncheckedCreateInput> {
          const image = imageId ? await tx.mediaAsset.findUnique({ where: { publicId: imageId } }) : null;
          if (imageId && !image) throw fieldError("imageId", "Choose an image from the library.");
          return { ...rest, assetId: image?.id ?? null, startsAt: toDate(startsAt), endsAt: toDate(endsAt) };
        },
        list: (tx) => tx.banner.findMany({ ...asset, orderBy: [{ position: "asc" }, { id: "asc" }] }),
        find: (tx, id) => tx.banner.findUnique({ where: { publicId: id }, ...asset }),
        create: (tx, data) => tx.banner.create({ data, ...asset }),
        update: (tx, id, data) => tx.banner.update({ where: { id }, data, ...asset }),
        remove: (tx, id) => tx.banner.delete({ where: { id } }),
        show: showBanner,
      },
    }),
    ...liveContentRoutes(services, {
      name: "popup",
      path: "popups",
      input: popupFields.superRefine(checkShown),
      view: popupView,
      store: {
        toData: (_tx, { startsAt, endsAt, ...rest }): Prisma.PopupUncheckedCreateInput => ({ ...rest, startsAt: toDate(startsAt), endsAt: toDate(endsAt) }),
        list: (tx) => tx.popup.findMany({ orderBy: { id: "desc" } }),
        find: (tx, id) => tx.popup.findUnique({ where: { publicId: id } }),
        create: (tx, data) => tx.popup.create({ data }),
        update: (tx, id, data) => tx.popup.update({ where: { id }, data }),
        remove: (tx, id) => tx.popup.delete({ where: { id } }),
        show: showPopup,
      },
    }),
    ...liveContentRoutes(services, {
      name: "faq",
      path: "faqs",
      input: faqFields,
      view: faqView,
      store: {
        toData: (_tx, input): Prisma.FaqUncheckedCreateInput => input,
        list: (tx) => tx.faq.findMany({ orderBy: [{ topic: "asc" }, { position: "asc" }, { id: "asc" }] }),
        find: (tx, id) => tx.faq.findUnique({ where: { publicId: id } }),
        create: (tx, data) => tx.faq.create({ data }),
        update: (tx, id, data) => tx.faq.update({ where: { id }, data }),
        remove: (tx, id) => tx.faq.delete({ where: { id } }),
        show: showFaq,
      },
    }),

    defineRoute({
      method: "get",
      path: "/v1/admin/redirects",
      summary: "List redirects",
      access: { kind: "staff", permission: "cms:read" },
      responses: { 200: { description: "Every redirect", schema: z.object({ data: z.array(redirectView) }) } },
      handler: async () => ({ data: (await db.redirect.findMany({ orderBy: { fromPath: "asc" } })).map((row) => ({ ...row, id: row.publicId, createdAt: row.createdAt.toISOString() })) }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/redirects",
      summary: "Send visitors from an old address to a new one",
      access: publish,
      body: z.object({ fromPath: localPath, toPath: link, permanent: z.boolean() }),
      responses: { 201: { description: "Added", schema: redirectView } },
      handler: ({ staff, body, meta }) =>
        uniqueField("fromPath", "This address already has a redirect.", db.$transaction(async (tx) => {
          // Following the chain from the new address must never lead back to the old one.
          let next: string | undefined = body.toPath.split(/[?#]/)[0];
          for (let step = 0; next !== undefined; step++) {
            if (next === body.fromPath || step > 20) throw fieldError("toPath", "This would send visitors in a circle.");
            next = (await tx.redirect.findUnique({ where: { fromPath: next } }))?.toPath.split(/[?#]/)[0];
          }
          const row = await tx.redirect.create({ data: body });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "redirect.created", entity: { type: "redirect", id: row.publicId }, changes: { ...body } });
          return { ...row, id: row.publicId, createdAt: row.createdAt.toISOString() };
        })),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/admin/redirects/{id}",
      summary: "Delete a redirect",
      access: { kind: "staff", permission: "cms:delete" },
      params: idParams,
      responses: { 204: { description: "Deleted" } },
      handler: ({ staff, params, meta }) =>
        db.$transaction(async (tx) => {
          const row = found(await tx.redirect.findUnique({ where: { publicId: params.id } }), "redirect");
          await tx.redirect.delete({ where: { id: row.id } });
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "redirect.deleted", entity: { type: "redirect", id: params.id }, changes: { fromPath: row.fromPath, toPath: row.toPath } });
        }),
    }),
  ];
}
