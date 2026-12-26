/** Formats whole paise as rupees. Paise are shown only when they are not zero. */
export function formatPaise(paise: number): string {
  if (!Number.isSafeInteger(paise)) throw new RangeError("Money must be a whole number of paise");
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: paise % 100 === 0 ? 0 : 2,
  }).format(paise / 100);
}

/** Whole percent saved on the MRP, rounded down so it is never overstated. */
export const savedPercent = (mrpPaise: number, pricePaise: number) => (mrpPaise > pricePaise ? Math.floor(((mrpPaise - pricePaise) * 100) / mrpPaise) : 0);

/** 1800 becomes "18%". */
export const formatRate = (basisPoints: number) => `${basisPoints / 100}%`;
