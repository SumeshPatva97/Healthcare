"use server";

import { listFrom, optionalFrom, optionalNumberFrom, textFrom, type FormState } from "@/lib/api/form";
import { save } from "@/lib/api/protected-submit";
import { api } from "@/lib/api/server";

type Fields = ("usage" | "warnings" | "allergens" | "storage" | "bestBefore" | "servingSize" | "licenceNumber" | "ingredients" | "nutrients")[];
type Documents = ("FSSAI_LICENCE" | "AYUSH_LICENCE" | "LAB_REPORT" | "LABEL_ARTWORK" | "IMPORT_LICENCE")[];

export async function saveBrand(_state: FormState, form: FormData): Promise<FormState> {
  const id = textFrom(form, "id");
  const body = { name: textFrom(form, "name"), slug: textFrom(form, "slug"), ownership: textFrom(form, "ownership") as "OWNED" | "THIRD_PARTY" };
  return save(form, () => (id ? api.PATCH("/v1/admin/brands/{id}", { params: { path: { id } }, body }) : api.POST("/v1/admin/brands", { body })), id ? "Brand saved." : "Brand added.");
}

export async function saveCategory(_state: FormState, form: FormData): Promise<FormState> {
  const id = textFrom(form, "id");
  const body = {
    name: textFrom(form, "name"),
    slug: textFrom(form, "slug"),
    description: textFrom(form, "description"),
    parentId: optionalFrom(form, "parentId"),
    position: Number(textFrom(form, "position")) || 0,
    minShelfPercent: optionalNumberFrom(form, "minShelfPercent"),
    minShelfDays: optionalNumberFrom(form, "minShelfDays"),
  };
  return save(form, () => (id ? api.PATCH("/v1/admin/categories/{id}", { params: { path: { id } }, body }) : api.POST("/v1/admin/categories", { body })), id ? "Category saved." : "Category added.");
}

export async function setArchived(_state: FormState, form: FormData): Promise<FormState> {
  const options = { params: { path: { id: textFrom(form, "id") } }, body: { archived: textFrom(form, "archived") === "yes" } };
  return save(form, () => (textFrom(form, "kind") === "brands" ? api.PUT("/v1/admin/brands/{id}/archived", options) : api.PUT("/v1/admin/categories/{id}/archived", options)), "Saved.");
}

export const addAttribute = async (_state: FormState, form: FormData): Promise<FormState> => save(form, () => api.POST("/v1/admin/attributes", { body: { name: textFrom(form, "name") } }), "Added.");
export const addAttributeValue = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(form, () => api.POST("/v1/admin/attributes/{id}/values", { params: { path: { id: textFrom(form, "id") } }, body: { value: textFrom(form, "value") } }), "Added.");

export const saveRequirements = async (_state: FormState, form: FormData): Promise<FormState> =>
  save(
    form,
    () => api.PUT("/v1/admin/regulatory-classes/{key}/requirements", { params: { path: { key: textFrom(form, "key") } }, body: { fields: listFrom(form, "fields") as Fields, documents: listFrom(form, "documents") as Documents } }),
    "Requirements saved.",
  );
