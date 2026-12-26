import type { Transaction } from "../../lib/services.js";

/** Whether this customer has received the product. Only then may they review it (A-038). */
export async function hasReceived(tx: Transaction, customerId: bigint, productId: bigint): Promise<boolean> {
  return (await tx.orderItem.findFirst({ where: { variant: { productId }, order: { customerId, status: "DELIVERED" } }, select: { id: true } })) !== null;
}
