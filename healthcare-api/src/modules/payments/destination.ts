import { z } from "../../http/openapi.js";
import { text } from "../../http/fields.js";
import type { Keys } from "../../lib/crypto.js";

/** Where to send a refund that cannot go back to the original payment. */
export const refundDestination = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("UPI"), upiId: z.string().trim().toLowerCase().max(100).regex(/^[\w.-]+@[a-z][a-z0-9]+$/, "Enter a UPI ID, such as name@bank.") }),
  z.object({
    kind: z.literal("BANK"),
    name: text(120),
    accountNumber: z.string().trim().regex(/^\d{8,20}$/, "Enter the account number, using digits only."),
    ifsc: z.string().trim().toUpperCase().regex(/^[A-Z]{4}0[A-Z0-9]{6}$/, "Enter an 11-character IFSC, such as HDFC0001234."),
  }),
]);
export type RefundDestination = z.output<typeof refundDestination>;

const context = (orderId: string) => `refund-destination:${orderId}`;
export const encryptDestination = (keys: Keys, orderId: string, destination: RefundDestination) => keys.encrypt(JSON.stringify(destination), context(orderId));
export const decryptDestination = (keys: Keys, orderId: string, value: string) => refundDestination.parse(JSON.parse(keys.decrypt(value, context(orderId))));
