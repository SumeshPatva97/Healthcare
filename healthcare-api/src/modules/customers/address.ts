import { phone, pincode, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { STATE_CODES } from "../organisations/gstin.js";

/** An Indian address, as typed by a customer. */
export const addressFields = {
  name: text(120),
  phone,
  line1: text(200),
  line2: z.string().trim().max(200).nullish().transform((value) => value || null),
  city: text(100),
  stateCode: z.enum(STATE_CODES, "Choose a state."),
  pincode,
};
export const postalAddress = z.object(addressFields);
export type PostalAddress = z.output<typeof postalAddress>;

export const postalAddressView = z
  .object({ name: z.string(), phone: z.string(), line1: z.string(), line2: z.string().nullable(), city: z.string(), stateCode: z.enum(STATE_CODES), pincode: z.string() })
  .openapi("PostalAddress");
