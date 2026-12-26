/** Two-digit GST state and territory codes in use. */
export const STATE_CODES = [
  "01", "02", "03", "04", "05", "06", "07", "08", "09", "10", "11", "12", "13", "14", "15", "16", "17", "18", "19",
  "20", "21", "22", "23", "24", "26", "27", "29", "30", "31", "32", "33", "34", "35", "36", "37", "38",
] as const;

const CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const FORMAT = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

export function gstinCheckDigit(first14: string): string {
  let sum = 0;
  for (const [index, char] of [...first14].entries()) {
    const product = CHARS.indexOf(char) * (index % 2 === 0 ? 1 : 2);
    sum += Math.floor(product / 36) + (product % 36);
  }
  return CHARS[(36 - (sum % 36)) % 36]!;
}

/** Catches typing mistakes. Whether the GSTIN is registered is checked by staff from the documents. */
export const isValidGstin = (value: string) =>
  FORMAT.test(value) && (STATE_CODES as readonly string[]).includes(value.slice(0, 2)) && gstinCheckDigit(value.slice(0, 14)) === value[14];
