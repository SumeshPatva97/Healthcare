import { describe, expect, it } from "vitest";
import { gstinCheckDigit, isValidGstin } from "../../src/modules/organisations/gstin.js";

describe("GSTIN", () => {
  it("accepts a correct number", () => {
    expect(isValidGstin("27AAPFU0939F1ZV")).toBe(true);
    expect(gstinCheckDigit("27AAPFU0939F1Z")).toBe("V");
  });

  it.each([
    ["one wrong character", "27AAPFU0938F1ZV"],
    ["two swapped digits", "27AAPFU9039F1ZV"],
    ["an unknown state", `99AAPFU0939F1Z${gstinCheckDigit("99AAPFU0939F1Z")}`],
    ["lower case", "27aapfu0939f1zv"],
    ["a missing character", "27AAPFU0939F1Z"],
    ["nothing", ""],
  ])("rejects %s", (_reason, value) => {
    expect(isValidGstin(value)).toBe(false);
  });
});
