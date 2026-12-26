"use server";

import { redirect } from "next/navigation";
import { jsonFrom, listFrom, numberFrom, optionalFrom, paiseFrom, submit, textFrom, typedValues, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";
import { rawFile } from "@/lib/api/upload";

const id = (form: FormData) => textFrom(form, "id");
const path = (form: FormData) => ({ params: { path: { id: id(form) } } });
const TOO_BIG = { message: "The file is too big.", fields: { file: "Use a file of 5 MB or less." } };
const NO_FILE = { message: "Choose a file.", fields: { file: "Choose a file." } };

function fileFrom(form: FormData, maximum = 5 * 1024 * 1024): File | FormState {
  const file = form.get("file");
  if (!(file instanceof File) || file.size === 0) return NO_FILE;
  return file.size > maximum ? TOO_BIG : file;
}

export async function createProduct(_state: FormState, form: FormData): Promise<FormState> {
  let created = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/products", { body: { name: textFrom(form, "name"), brandId: textFrom(form, "brandId"), classKey: textFrom(form, "classKey") } });
      created = result.data?.id ?? "";
      return result;
    },
    "Draft created.",
  );
  if (created) redirect(`/products/${created}`);
  return state;
}

export async function saveProduct(_state: FormState, form: FormData): Promise<FormState> {
  const detail = (name: string) => optionalFrom(form, `compliance.${name}`);
  const e1 = textFrom(form, "compliance.containsScheduleE1");
  return save(
    form,
    () =>
      api.PUT("/v1/admin/products/{id}", {
        ...path(form),
        body: {
          version: numberFrom(form, "version"),
          name: textFrom(form, "name"),
          slug: textFrom(form, "slug"),
          brandId: textFrom(form, "brandId"),
          classKey: textFrom(form, "classKey"),
          taxClassId: optionalFrom(form, "taxClassId"),
          categoryIds: listFrom(form, "categoryIds"),
          summary: optionalFrom(form, "summary"),
          description: optionalFrom(form, "description"),
          searchKeywords: optionalFrom(form, "searchKeywords"),
          imageIds: listFrom(form, "imageIds"),
          compliance: {
            usage: detail("usage"), warnings: detail("warnings"), allergens: detail("allergens"), storage: detail("storage"), bestBefore: detail("bestBefore"),
            servingSize: detail("servingSize"), licenceNumber: detail("licenceNumber"), manufacturerName: detail("manufacturerName"),
            manufacturerAddress: detail("manufacturerAddress"), marketerName: detail("marketerName"), marketerAddress: detail("marketerAddress"),
            countryOfOrigin: detail("countryOfOrigin"), containsScheduleE1: e1 === "" ? null : e1 === "yes",
          },
          nutrients: jsonFrom<{ name: string; per100: string; perServing: string }>(form, "nutrients"),
          ingredients: jsonFrom<{ name: string; quantity: string }>(form, "ingredients"),
        },
      }),
    "Product saved.",
  );
}

export async function saveVariant(_state: FormState, form: FormData): Promise<FormState> {
  const variantId = textFrom(form, "variantId");
  const body = {
    sku: textFrom(form, "sku"),
    barcode: optionalFrom(form, "barcode"),
    name: textFrom(form, "name"),
    netQuantity: textFrom(form, "netQuantity"),
    weightGrams: numberFrom(form, "weightGrams"),
    mrpPaise: paiseFrom(form, "mrpPaise"),
    wholesaleMinQuantity: numberFrom(form, "wholesaleMinQuantity"),
    wholesaleMultiple: numberFrom(form, "wholesaleMultiple"),
    lowStockLevel: numberFrom(form, "lowStockLevel"),
    attributeValueIds: [...form].flatMap(([name, value]) => (name.startsWith("attributeValueIds.") && typeof value === "string" && value ? [value] : [])),
    position: Number(textFrom(form, "position")) || 0,
  };
  if (!variantId) return save(form, () => api.POST("/v1/admin/products/{id}/variants", { ...path(form), body }), "Variant added.");
  return save(
    form,
    () => api.PUT("/v1/admin/products/{id}/variants/{variantId}", { params: { path: { id: id(form), variantId } }, body: { ...body, archived: textFrom(form, "archived") === "yes" } }),
    "Variant saved.",
  );
}

export async function addImage(_state: FormState, form: FormData): Promise<FormState> {
  const file = fileFrom(form);
  if (!(file instanceof File)) return { ...file, values: typedValues(form) };
  return save(form, () => api.POST("/v1/admin/products/{id}/images", { params: { path: { id: id(form) }, query: { fileName: file.name.slice(-150), alt: textFrom(form, "alt") } }, ...rawFile(file) }), "Image added.");
}

type DocumentKind = "FSSAI_LICENCE" | "AYUSH_LICENCE" | "LAB_REPORT" | "LABEL_ARTWORK" | "IMPORT_LICENCE" | "OTHER";
export async function addDocument(_state: FormState, form: FormData): Promise<FormState> {
  const file = fileFrom(form);
  if (!(file instanceof File)) return { ...file, values: typedValues(form) };
  const query = { kind: textFrom(form, "kind") as DocumentKind, fileName: file.name.slice(-150), expiresOn: optionalFrom(form, "expiresOn") ?? undefined };
  return save(form, () => api.POST("/v1/admin/products/{id}/documents", { params: { path: { id: id(form) }, query }, ...rawFile(file) }), "Document added.");
}

export const removeDocument = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.DELETE("/v1/admin/products/{id}/documents/{documentId}", { params: { path: { id: id(form), documentId: textFrom(form, "documentId") } } }), "Document removed.");

const step = (form: FormData) => ({ ...path(form), body: { version: numberFrom(form, "version"), note: optionalFrom(form, "note") ?? "" } });
const optionalStep = (form: FormData) => ({ ...path(form), body: { version: numberFrom(form, "version"), note: optionalFrom(form, "note") ?? undefined } });
export const submitForReview = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/products/{id}/submit", optionalStep(form)), "Sent for review.");
export const approveProduct = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/products/{id}/approve", optionalStep(form)), "Published. The product is now in the store.");
export const returnProduct = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/products/{id}/return", step(form)), "Returned to draft.");
export const archiveProduct = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/products/{id}/archive", optionalStep(form)), "Archived.");
export const restoreProduct = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/products/{id}/restore", optionalStep(form)), "Restored as a draft.");

export async function checkImport(_state: FormState, form: FormData): Promise<FormState> {
  const file = fileFrom(form, 2 * 1024 * 1024);
  if (!(file instanceof File)) return file === TOO_BIG ? { message: "The file is too big.", fields: { file: "Use a file of 2 MB or less." } } : file;
  let job = "";
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/admin/product-imports", { params: { query: { fileName: file.name.slice(-150) } }, ...rawFile(file) });
      job = result.data?.id ?? "";
      return result;
    },
    "Checked.",
  );
  if (job) redirect(`/products/import?job=${job}`);
  return state;
}
export const applyImport = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/product-imports/{id}/apply", { ...path(form), body: { skipErrors: textFrom(form, "skipErrors") === "yes" } }), "Products added as drafts.");
export const cancelImport = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/product-imports/{id}/cancel", path(form)), "Import closed.");
