import type { Address } from "@/lib/labels";
import { textFrom } from "./form";

/** The fields of AddressFields. `phone` is used when the address has no number of its own. */
export function addressFrom(form: FormData, kind: "shipping" | "billing", phone = textFrom(form, "phone")) {
  const text = (field: string) => textFrom(form, `${kind}.${field}`);
  return {
    name: text("name"),
    phone: text("phone").trim() || phone,
    line1: text("line1"),
    line2: text("line2").trim() || null,
    city: text("city"),
    stateCode: text("stateCode") as Address["stateCode"],
    pincode: text("pincode"),
  };
}

/** The fields of DestinationFields. */
export function destinationFrom(form: FormData) {
  const text = (name: string) => textFrom(form, `destination.${name}`);
  return text("kind") === "BANK"
    ? { kind: "BANK" as const, name: text("name"), accountNumber: text("accountNumber"), ifsc: text("ifsc") }
    : { kind: "UPI" as const, upiId: text("upiId") };
}
