"use server";

import { redirect } from "next/navigation";
import { jsonFrom, listFrom, numberFrom, optionalFrom, submit, textFrom, timeFrom, typedValues, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import type { PickerImage } from "@/components/ui/image-picker";
import type { components } from "@/lib/api/schema";
import { api } from "@/lib/api/server";
import { rawFile } from "@/lib/api/upload";
import { menuErrors, menuFrom } from "@/lib/menu-text";

type Block = components["schemas"]["ContentBlockInput"];
const id = (form: FormData) => textFrom(form, "id");
const path = (form: FormData) => ({ params: { path: { id: id(form) } } });
const number = (form: FormData) => ({ number: numberFrom(form, "number") });

export async function createPage(_state: FormState, form: FormData): Promise<FormState> {
  let created = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/pages", { body: { kind: textFrom(form, "kind") as "PAGE" | "POLICY" | "ARTICLE", title: textFrom(form, "title"), slug: textFrom(form, "slug") } });
      created = result.data?.id ?? "";
      return result;
    },
    "Draft created.",
  );
  if (created) redirect(`/content/${created}`);
  return state;
}

export const savePage = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () =>
      api.PUT("/v1/admin/pages/{id}", {
        ...path(form),
        body: {
          basedOn: numberFrom(form, "basedOn"), title: textFrom(form, "title"), excerpt: optionalFrom(form, "excerpt"), seoTitle: optionalFrom(form, "seoTitle"),
          seoDescription: optionalFrom(form, "seoDescription"), seoImageId: optionalFrom(form, "seoImageId"), canonical: optionalFrom(form, "canonical"), noindex: textFrom(form, "noindex") === "yes", schemaMarkup: optionalFrom(form, "schemaMarkup"),
          coverId: optionalFrom(form, "coverId"), blocks: jsonFrom<Block>(form, "blocks"),
        },
      }),
    "Draft saved. Visitors do not see it until it is published.",
  );
export const publishPage = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/pages/{id}/publish", { ...path(form), body: number(form) }), "Published.");
export const unpublishPage = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/pages/{id}/unpublish", path(form)), "Hidden from visitors.");
export async function schedulePage(_state: FormState, form: FormData): Promise<FormState> {
  const at = timeFrom(form, "at");
  if (!at && textFrom(form, "cancel") !== "yes") return { message: "Choose a date and time.", fields: { at: "Choose a date and time." }, values: typedValues(form) };
  return save(form, () => api.POST("/v1/admin/pages/{id}/schedule", { ...path(form), body: { ...number(form), at } }), at ? "Scheduled." : "Schedule cancelled.");
}
export const restoreVersion = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/pages/{id}/restore-version", { ...path(form), body: number(form) }), "Copied into a new draft.");
export const changeSlug = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.PUT("/v1/admin/pages/{id}/slug", { ...path(form), body: { slug: textFrom(form, "slug") } }), "Address changed.");
export const archivePage = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PUT("/v1/admin/pages/{id}/archived", { ...path(form), body: { archived: textFrom(form, "archived") === "yes" } }), "Saved.");
export async function previewPage(_state: FormState, form: FormData): Promise<FormState> {
  let url = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/pages/{id}/preview-link", { ...path(form), body: number(form) });
      url = result.data?.url ?? "";
      return result;
    },
    "Preview ready.",
  );
  if (url) redirect(url);
  return state;
}

/** Sends what is typed at this moment, so the preview can show it. Nothing is saved. */
export async function previewDraft(pageId: string, form: FormData): Promise<{ url?: string; incomplete: number[]; message?: string }> {
  let answer: { url: string; incomplete: number[] } | undefined;
  const body = { title: textFrom(form, "title"), excerpt: optionalFrom(form, "excerpt"), coverId: optionalFrom(form, "coverId"), blocks: jsonFrom<unknown>(form, "blocks") };
  const { ok, message } = await submit(
    form,
    async () => {
      const result = await api.PUT("/v1/admin/pages/{id}/draft-preview", { params: { path: { id: pageId } }, body });
      answer = result.data;
      return result;
    },
    "",
  );
  return answer ?? { incomplete: [], message: ok ? undefined : message };
}

export async function duplicatePage(_state: FormState, form: FormData): Promise<FormState> {
  let copy = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/pages/{id}/duplicate", path(form));
      copy = result.data?.id ?? "";
      return result;
    },
    "Copied.",
  );
  if (copy) redirect(`/content/${copy}`);
  return state;
}
export async function changeDate(_state: FormState, form: FormData): Promise<FormState> {
  const date = timeFrom(form, "date");
  if (!date) return { message: "Choose a date and time.", fields: { date: "Choose a date and time." }, values: typedValues(form) };
  return save(form, () => api.PUT("/v1/admin/pages/{id}/article-date", { ...path(form), body: { date } }), "Date changed.");
}

export async function findImages(q: string): Promise<PickerImage[]> {
  const { data } = await api.GET("/v1/admin/media", { params: { query: { q: q.slice(0, 100), pageSize: 50 } } });
  return data?.data ?? [];
}
/** Adds an image from inside the page editor, and tells the editor which one it is. */
export async function addImage(form: FormData): Promise<FormState & { image?: PickerImage }> {
  let image: PickerImage | undefined;
  const state = await uploadWith(form, async (call) => {
    const result = await call();
    image = result.data;
    return result;
  });
  return { ...state, image };
}

export async function saveMenu(_state: FormState, form: FormData): Promise<FormState> {
  const items = menuFrom(jsonFrom(form, "items"));
  if (!items) return { message: "The first link cannot be inside another one.", values: typedValues(form) };
  const state = await save(form, () => api.PUT("/v1/admin/menus/{place}", { params: { path: { place: textFrom(form, "place") as "HEADER" | "FOOTER" } }, body: { items } }), "Menu saved.");
  return state.fields ? { ...state, fields: menuErrors(items, state.fields) } : state;
}

const shown = (form: FormData) => ({ published: textFrom(form, "published") === "yes", startsAt: timeFrom(form, "startsAt"), endsAt: timeFrom(form, "endsAt"), linkLabel: optionalFrom(form, "linkLabel"), href: optionalFrom(form, "href") });
const position = (form: FormData) => Number(textFrom(form, "position")) || 0;

export async function saveBanner(_state: FormState, form: FormData): Promise<FormState> {
  const body = { title: textFrom(form, "title"), text: optionalFrom(form, "text"), imageId: listFrom(form, "imageId")[0] ?? null, position: position(form), ...shown(form) };
  return save(form, () => (id(form) ? api.PUT("/v1/admin/banners/{id}", { ...path(form), body }) : api.POST("/v1/admin/banners", { body })), "Banner saved.");
}
export async function savePopup(_state: FormState, form: FormData): Promise<FormState> {
  const body = { title: textFrom(form, "title"), text: textFrom(form, "text"), ...shown(form) };
  return save(form, () => (id(form) ? api.PUT("/v1/admin/popups/{id}", { ...path(form), body }) : api.POST("/v1/admin/popups", { body })), "Popup saved.");
}
export async function saveFaq(_state: FormState, form: FormData): Promise<FormState> {
  const body = { topic: textFrom(form, "topic"), question: textFrom(form, "question"), answer: textFrom(form, "answer"), position: position(form), published: textFrom(form, "published") === "yes" };
  return save(form, () => (id(form) ? api.PUT("/v1/admin/faqs/{id}", { ...path(form), body }) : api.POST("/v1/admin/faqs", { body })), "Question saved.");
}
export const saveRedirect = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/redirects", { body: { fromPath: textFrom(form, "fromPath"), toPath: textFrom(form, "toPath"), permanent: true } }), "Redirect added.");

export async function removeItem(_state: FormState, form: FormData): Promise<FormState> {
  const remove = {
    banner: () => api.DELETE("/v1/admin/banners/{id}", path(form)),
    popup: () => api.DELETE("/v1/admin/popups/{id}", path(form)),
    faq: () => api.DELETE("/v1/admin/faqs/{id}", path(form)),
    redirect: () => api.DELETE("/v1/admin/redirects/{id}", path(form)),
  }[textFrom(form, "kind") as "banner" | "popup" | "faq" | "redirect"];
  return save(form, remove, "Deleted.");
}

type Upload = () => ReturnType<typeof sendImage>;
const sendImage = (file: File, alt: string) => api.POST("/v1/admin/media/uploads", { params: { query: { fileName: file.name.slice(-150), alt } }, ...rawFile(file) });
async function uploadWith(form: FormData, run: (call: Upload) => ReturnType<Upload>): Promise<FormState> {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return { message: "Choose a file.", fields: { file: "Choose a file." }, values: typedValues(form) };
  if (file.size > 5 * 1024 * 1024) return { message: "The file is too big.", fields: { file: "Use a file of 5 MB or less." }, values: typedValues(form) };
  return save(form, () => run(() => sendImage(file, textFrom(form, "alt"))), "Image added.");
}
export const uploadMedia = async (_state: FormState, form: FormData): Promise<FormState> => uploadWith(form, (call) => call());
export const saveMedia = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.PATCH("/v1/admin/media/{id}", { ...path(form), body: { alt: textFrom(form, "alt"), archived: textFrom(form, "archived") === "yes" } }), "Saved.");
