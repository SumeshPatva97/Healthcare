import type { components } from "@/lib/api/schema";
import { STATES } from "@/lib/labels";

export function PostalAddress({ address }: { address: components["schemas"]["PostalAddress"] }) {
  return (
    <address className="not-italic break-words">
      <strong>{address.name}</strong><br />
      {[address.line1, address.line2].filter(Boolean).join(", ")}<br />
      {address.city}, {STATES[address.stateCode]} {address.pincode}<br />
      {address.phone}
    </address>
  );
}
