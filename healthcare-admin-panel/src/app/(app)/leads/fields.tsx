import "server-only";
import { FormField, FormSelect } from "@/components/ui/action-form";
import { api, load } from "@/lib/api/server";
import type { components } from "@/lib/api/schema";

type Lead = Pick<components["schemas"]["Lead"], "name" | "email" | "phone" | "company" | "product">;

/** Who the person is and what they ask about, for a new lead and for corrections. */
export async function ContactFields({ lead, mayReadProducts }: { lead?: Lead; mayReadProducts: boolean }) {
  const products = mayReadProducts ? await load(api.GET("/v1/admin/products", { params: { query: { pageSize: 100, status: "PUBLISHED" } } })) : null;
  const current = lead?.product;
  const options = (products?.data ?? []).map(({ id, name }) => ({ value: id, label: name }));
  if (current && !options.some(({ value }) => value === current.id)) options.unshift({ value: current.id, label: current.name });
  return (
    <>
      <FormField label="Name" name="name" required maxLength={120} defaultValue={lead?.name} />
      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Email" name="email" type="email" maxLength={254} defaultValue={lead?.email ?? ""} hint="An email or a phone number is needed." />
        <FormField label="Phone" name="phone" type="tel" maxLength={20} defaultValue={lead?.phone ?? ""} hint="Indian mobile number" />
        <FormField label="Company" name="company" maxLength={200} defaultValue={lead?.company ?? ""} />
        {products ? <FormSelect label="Asks about" name="productId" defaultValue={current?.id ?? ""} options={[{ value: "", label: "No product" }, ...options]} /> : <input type="hidden" name="productId" value={current?.id ?? ""} />}
      </div>
    </>
  );
}
