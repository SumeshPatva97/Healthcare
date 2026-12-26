"use server";

import { redirect } from "next/navigation";
import { submit, textFrom, typedValues, type FormState } from "@/lib/api/form";
import { destinationFrom } from "@/lib/api/form-parts";
import { api } from "@/lib/api/server";
import { orderPath, type StoreReturn } from "@/lib/orders";

/** An order, and the key from a guest's link to it. */
type Holder = { id: string; key?: string };
const at = ({ id, key }: Holder) => ({ params: { path: { id }, query: { key } } });

const MAX_BYTES = 5 * 1024 * 1024;

/** Saves one photo and returns its ID, or says what is wrong. */
export async function addPhoto(holder: Holder, form: FormData): Promise<{ id: string } | { problem: string }> {
  const file = form.get("photo");
  if (!(file instanceof File) || file.size === 0) return { problem: "Choose a photo." };
  if (file.size > MAX_BYTES) return { problem: "Use a photo of 5 MB or less." };
  let id: string | undefined;
  const state = await submit(
    form,
    async () => {
      const result = await api.POST("/v1/store/orders/{id}/return-photos", {
        ...at(holder),
        // The contract describes the file as text. It is sent as it is.
        body: file as unknown as string,
        bodySerializer: (body) => body as unknown as File,
        headers: { "Content-Type": "application/octet-stream" },
      });
      id = result.data?.id;
      return result;
    },
    "",
  );
  return id ? { id } : { problem: state.fields?.file ?? state.message ?? "This photo could not be added." };
}

/** Only tidies up: a photo that is not sent with a return is removed after a day in any case. */
export async function removePhoto({ id, key }: Holder, photoId: string): Promise<void> {
  await api.DELETE("/v1/store/orders/{id}/return-photos/{photoId}", { params: { path: { id, photoId }, query: { key } } }).catch(() => null);
}

export async function sendReturn(holder: Holder, _state: FormState, form: FormData): Promise<FormState> {
  const photoIds = textFrom(form, "photoIds").split(",").filter(Boolean);
  const values = () => ({ ...typedValues(form), photoIds: photoIds.join(",") });
  const refuse = (field: string, message: string): FormState => ({ message, fields: { [field]: message }, values: values() });
  if (textFrom(form, "adding")) return refuse("photoIds", "Wait until your photos have been added, then send again.");

  // Without JavaScript the photos arrive with the form.
  for (const file of form.getAll("photos")) {
    if (!(file instanceof File) || file.size === 0) continue;
    const one = new FormData();
    one.set("photo", file);
    const added = await addPhoto(holder, one);
    if ("problem" in added) return refuse("photoIds", added.problem);
    photoIds.push(added.id);
  }

  const items = [...form.keys()]
    .flatMap((name) => (name.startsWith("quantity.") ? [{ itemId: name.slice("quantity.".length), quantity: Number(textFrom(form, name)) }] : []))
    .filter(({ quantity }) => quantity !== 0);
  if (!items.length) return refuse("items", "Enter how many units you want to return.");

  const body = {
    reason: textFrom(form, "reason") as StoreReturn["reason"],
    details: textFrom(form, "details"),
    items,
    photoIds,
    destination: form.has("destination.kind") ? destinationFrom(form) : null,
  };
  const state = await submit(form, () => api.POST("/v1/store/orders/{id}/returns", { ...at(holder), body }), "");
  if (state.ok) redirect(orderPath(holder.id, holder.key));
  // The API names a wrong row by its place in the list, the form by its product.
  const fields = state.fields && Object.fromEntries(Object.entries(state.fields).map(([name, text]) => [name.replace(/^items\.(\d+)\.\w+$/, (_all, index: string) => `quantity.${items[Number(index)]?.itemId}`), text]));
  return { ...state, fields, values: values() };
}
