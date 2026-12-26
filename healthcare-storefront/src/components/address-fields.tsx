import { FormField, FormSelect } from "@/components/ui/action-form";
import type { components } from "@/lib/api/schema";
import { optionsOf, STATES } from "@/lib/labels";

type AddressFieldsProps = {
  address?: components["schemas"]["PostalAddress"];
  /** For a form with more than one address. The API names its errors in the same way. */
  kind?: "shipping" | "billing";
};

/** The checkout asks for a mobile number once, so there the one for the address may be left empty. */
export function AddressFields({ address, kind }: AddressFieldsProps) {
  const name = (field: string) => (kind ? `${kind}.${field}` : field);
  const fill = (hint: string) => (kind ? `${kind} ${hint}` : hint);
  return (
    <>
      <FormField label="Name" name={name("name")} required maxLength={120} autoComplete={fill("name")} defaultValue={address?.name} />
      <FormField label="Address" name={name("line1")} required maxLength={200} autoComplete={fill("address-line1")} defaultValue={address?.line1} />
      <FormField label="Area or landmark" name={name("line2")} maxLength={200} autoComplete={fill("address-line2")} defaultValue={address?.line2 ?? ""} />
      <div className="grid gap-5 sm:grid-cols-2">
        <FormField label="City" name={name("city")} required maxLength={100} autoComplete={fill("address-level2")} defaultValue={address?.city} />
        <FormField label="PIN code" name={name("pincode")} required inputMode="numeric" maxLength={6} autoComplete={fill("postal-code")} defaultValue={address?.pincode} />
      </div>
      <FormSelect label="State" name={name("stateCode")} required autoComplete={fill("address-level1")} defaultValue={address?.stateCode ?? ""} options={[{ value: "", label: "Choose a state" }, ...optionsOf(STATES)]} />
      <FormField label="Mobile number" name={name("phone")} type="tel" required={!kind} autoComplete={fill("tel")} defaultValue={address?.phone} hint={kind && "Only if it is different from your own number."} />
    </>
  );
}
