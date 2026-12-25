export type DeliveryEstimate = { deliverable: false } | { deliverable: true; minDays: number; maxDays: number };

/** The delivery company. The Shiprocket adapter arrives with the account; this one is the test adapter. */
export type Courier = { estimate(pincode: string): Promise<DeliveryEstimate> };

/** Delivers everywhere except to army post offices, whose PIN codes start with 9, and faster to big cities. */
export const createLocalCourier = (): Courier => ({
  async estimate(pincode) {
    if (pincode.startsWith("9")) return { deliverable: false };
    return /^(?:110|400|411|500|560|600|700)/.test(pincode) ? { deliverable: true, minDays: 2, maxDays: 3 } : { deliverable: true, minDays: 4, maxDays: 7 };
  },
});
