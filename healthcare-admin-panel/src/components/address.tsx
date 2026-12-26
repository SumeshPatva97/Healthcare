import type { components } from "@/lib/api/schema";
import { GST_STATES } from "@/lib/gst-states";

export const stateName = (code: string) => GST_STATES.find(({ value }) => value === code)?.label ?? code;

export function Address({ name, line1, line2, city, stateCode, pincode, phone }: components["schemas"]["PostalAddress"]) {
  return (
    <address className="break-words not-italic">
      <strong>{name}</strong><br />
      {line1}<br />
      {line2 && <>{line2}<br /></>}
      {city}, {stateName(stateCode)} {pincode}<br />
      Phone: {phone}
    </address>
  );
}
