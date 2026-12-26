import type { Services } from "../../lib/services.js";
import { fieldError } from "../customers/helpers.js";

/** Asks the courier about a PIN code. When it does not answer, the order may still be placed (A-039). */
export async function checkDelivery({ courier, logger }: Pick<Services, "courier" | "logger">, pincode: string) {
  const none = { minDays: null, maxDays: null };
  try {
    const estimate = await courier.estimate(pincode);
    return estimate.deliverable ? { status: "DELIVERABLE" as const, minDays: estimate.minDays, maxDays: estimate.maxDays } : { status: "NOT_DELIVERABLE" as const, ...none };
  } catch (error) {
    logger.warn({ err: error }, "The delivery check failed");
    return { status: "UNKNOWN" as const, ...none };
  }
}

export async function assertDelivered(services: Pick<Services, "courier" | "logger">, pincode: string): Promise<void> {
  if ((await checkDelivery(services, pincode)).status === "NOT_DELIVERABLE") throw fieldError("shipping.pincode", "We cannot deliver to this PIN code yet.");
}
