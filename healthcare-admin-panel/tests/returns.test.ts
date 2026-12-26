import { describe, expect, it } from "vitest";
import { completionFrom, rowName } from "@/app/(app)/returns/inspection";

const ITEM = "0b9f6a52-5f0c-4c0e-9c86-0d2f3c9f1a11";
const formOf = (values: Record<string, string>) => {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
};

describe("the inspection form", () => {
  // Batch numbers are typed by people, so they can hold any sign.
  const [first, second] = [rowName(ITEM, "B:1.2"), rowName(ITEM, "B-2")];
  const form = formOf({
    [`sellable.${first}`]: "0", [`discarded.${first}`]: "0", [`note.${first}`]: "",
    [`sellable.${second}`]: "2", [`discarded.${second}`]: "", [`note.${second}`]: "Seal broken",
    [`refund.${ITEM}`]: "2", shipping: "yes",
  });

  it("sends only batches from which something came back", () => {
    expect(completionFrom(form).body).toEqual({
      inspections: [{ itemId: ITEM, batchNumber: "B-2", sellable: 2, discarded: 0, note: "Seal broken" }],
      refund: { items: [{ itemId: ITEM, quantity: 2 }], shipping: true },
    });
  });

  it("keeps the whole batch number", () => {
    const other = formOf({ [`sellable.${first}`]: "1", [`discarded.${first}`]: "0" });
    expect(completionFrom(other).body.inspections).toMatchObject([{ itemId: ITEM, batchNumber: "B:1.2" }]);
  });

  it("puts errors beside the right box, and never reads a wrong number as 0", () => {
    const { withNames } = completionFrom(form);
    expect(withNames({ fields: { "inspections.0.batchNumber": "Only 1 was sent.", "refund.items.0.quantity": "Too many." } }).fields).toEqual({ [`sellable.${second}`]: "Only 1 was sent.", [`refund.${ITEM}`]: "Too many." });
    expect(completionFrom(formOf({ [`sellable.${first}`]: "two", [`discarded.${first}`]: "0" })).body.inspections).toMatchObject([{ sellable: NaN }]);
  });
});
