import type { Transaction } from "../../lib/services.js";

type Question = (tx: Transaction, customerId: bigint, productId: bigint) => Promise<boolean>;

/**
 * Whether this customer has received the product. Only then may they review it.
 * Orders come in Phase 5, which connects this to delivered orders. Until then nobody can write a review.
 */
export const hasReceived: Question = async () => false;
