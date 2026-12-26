import type { FormState } from "@/lib/api/form";
import { optionalFrom, textFrom } from "@/lib/api/form";

/** One row of the inspection form: a returned product and a batch it may have come from. */
export const rowName = (itemId: string, batchNumber: string) => `${itemId}:${batchNumber}`;

const namesWith = (form: FormData, prefix: string) => [...form.keys()].flatMap((name) => (name.startsWith(prefix) ? [name.slice(prefix.length)] : []));
/** An empty box means 0. Anything that is not a number becomes NaN, which the API refuses. */
const unitsFrom = (form: FormData, name: string) => Number(textFrom(form, name).trim());

/** Reads the inspection and the refund. Rows without units are left out, because nothing came back from that batch. */
export function completionFrom(form: FormData) {
  const rows = namesWith(form, "sellable.")
    .map((row) => ({ row, sellable: unitsFrom(form, `sellable.${row}`), discarded: unitsFrom(form, `discarded.${row}`), note: optionalFrom(form, `note.${row}`) ?? "" }))
    .filter(({ sellable, discarded }) => sellable !== 0 || discarded !== 0);
  const items = namesWith(form, "refund.").map((itemId) => ({ itemId, quantity: unitsFrom(form, `refund.${itemId}`) })).filter(({ quantity }) => quantity !== 0);
  return {
    body: {
      inspections: rows.map(({ row, ...rest }) => ({ itemId: row.slice(0, 36), batchNumber: row.slice(37), ...rest })),
      refund: { items, shipping: textFrom(form, "shipping") === "yes" },
    },
    /** The API names a wrong row by its place in the list, the form by its product and batch. */
    withNames: (state: FormState): FormState => ({
      ...state,
      fields:
        state.fields &&
        Object.fromEntries(
          Object.entries(state.fields).map(([name, text]) => {
            const [, index, key] = /^inspections\.(\d+)\.(\w+)$/.exec(name) ?? [];
            if (index) return [`${key === "discarded" || key === "note" ? key : "sellable"}.${rows[Number(index)]?.row}`, text];
            const [, item] = /^refund\.items\.(\d+)\./.exec(name) ?? [];
            return [item ? `refund.${items[Number(item)]?.itemId}` : name, text];
          }),
        ),
    }),
  };
}
