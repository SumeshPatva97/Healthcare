import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { Badge } from "@/components/ui/badge";
import { ActionForm, FormCheckbox, FormField, FormSelect } from "@/components/ui/action-form";
import { api } from "@/lib/api/server";
import { optionsOf, STATES, type Address } from "@/lib/labels";
import { addAddress, removeAddress, updateAddress } from "../actions";
import { required } from "../require";

export const metadata: Metadata = { title: "Your addresses" };

function AddressFields({ address }: { address?: Address }) {
  return (
    <>
      <FormField label="Name" name="name" required maxLength={120} autoComplete="name" defaultValue={address?.name} />
      <FormField label="Mobile number" name="phone" type="tel" required autoComplete="tel" defaultValue={address?.phone} />
      <FormField label="Address" name="line1" required maxLength={200} autoComplete="address-line1" defaultValue={address?.line1} />
      <FormField label="Area or landmark" name="line2" maxLength={200} autoComplete="address-line2" defaultValue={address?.line2 ?? ""} />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="City" name="city" required maxLength={100} autoComplete="address-level2" defaultValue={address?.city} />
        <FormField label="PIN code" name="pincode" required inputMode="numeric" maxLength={6} autoComplete="postal-code" defaultValue={address?.pincode} />
      </div>
      <FormSelect label="State" name="stateCode" required defaultValue={address?.stateCode ?? ""} options={[{ value: "", label: "Choose a state" }, ...optionsOf(STATES)]} />
      {!address?.isDefault && <FormCheckbox name="isDefault" label="Use as my main address" />}
    </>
  );
}

export default async function AddressesPage() {
  const { data } = await required(api.GET("/v1/store/account/addresses"));
  return (
    <>
      <h1 className="text-3xl font-extrabold">Your addresses</h1>
      {data.length === 0 && <p className="text-muted">You have no saved addresses yet.</p>}
      <ul className="space-y-4">
        {data.map((address) => (
          <li key={address.id} className="space-y-4 rounded-2xl border border-line bg-surface p-5">
            <div>
              <p className="flex flex-wrap items-center gap-2 font-bold">
                {address.name} {address.isDefault && <Badge>Main address</Badge>}
              </p>
              <p className="text-muted">
                {[address.line1, address.line2, address.city].filter(Boolean).join(", ")}, {STATES[address.stateCode]} {address.pincode}
              </p>
              <p className="text-muted">{address.phone}</p>
            </div>
            <details>
              <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent-text">Change<span className="sr-only"> the address of {address.name}, {address.city}</span></summary>
              <div className="mt-3 space-y-6">
                <ActionForm action={updateAddress.bind(null, address.id)} submitLabel="Save address"><AddressFields address={address} /></ActionForm>
                <ActionForm action={removeAddress.bind(null, address.id)} submitLabel="Remove this address" variant="danger" className="space-y-2" />
              </div>
            </details>
          </li>
        ))}
      </ul>
      <Panel title="Add an address">
        <ActionForm action={addAddress} submitLabel="Save address"><AddressFields /></ActionForm>
      </Panel>
    </>
  );
}
