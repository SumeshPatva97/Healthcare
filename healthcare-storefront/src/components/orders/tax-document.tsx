import { PostalAddress } from "@/components/postal-address";
import { PrintButton } from "@/components/ui/print-button";
import type { components } from "@/lib/api/schema";
import { formatDate, STATES } from "@/lib/labels";
import { formatPaise, formatRate } from "@/lib/money";

type Document = components["schemas"]["TaxDocument"];
type Amounts = Pick<Document, "taxablePaise" | "cgstPaise" | "sgstPaise" | "igstPaise" | "totalPaise">;

const cell = "border border-black px-2 py-1.5 align-top";
const number = `${cell} text-right whitespace-nowrap`;
const stateName = (code: string) => `${STATES[code as keyof typeof STATES] ?? code} (${code})`;

/** An invoice or credit note for paper: black on white in both themes. */
export function TaxDocument({ document }: { document: Document }) {
  const { kind, seller, buyer, against, interState, lines } = document;
  const taxes: { name: string; amount: (row: Amounts) => number; share: number }[] = interState
    ? [{ name: "IGST", amount: (row) => row.igstPaise, share: 1 }]
    : [{ name: "CGST", amount: (row) => row.cgstPaise, share: 2 }, { name: "SGST", amount: (row) => row.sgstPaise, share: 2 }];
  const facts: [string, string][] = [
    [kind === "INVOICE" ? "Invoice number" : "Credit note number", document.number],
    ["Date", formatDate(document.issuedOn)],
    ["Order", document.orderNumber],
    ["Place of supply", stateName(document.placeOfSupply)],
    ...(against ? ([["For invoice", `${against.number} of ${formatDate(against.issuedOn)}`], ["Reason", against.reason]] as [string, string][]) : []),
  ];
  return (
    <div className="space-y-4">
      <PrintButton />
      {/* The focus colour of the light theme, because the paper is white in both. */}
      <article className="space-y-6 bg-white p-5 text-sm text-black [--focus:#0369a1] sm:p-8 print:p-0">
        <div className="flex flex-wrap justify-between gap-6">
          <div className="max-w-sm">
            <p className="text-lg font-bold">{seller.legalName}</p>
            <p className="whitespace-pre-line">{seller.address}</p>
            <p>GSTIN: {seller.gstin}</p>
            <p>State: {stateName(seller.stateCode)}</p>
            {seller.fssaiLicence && <p>FSSAI licence: {seller.fssaiLicence}</p>}
            <p>{[seller.email, seller.phone].filter(Boolean).join(", ")}</p>
          </div>
          <div className="max-w-sm">
            <h1 className="text-xl font-bold">{kind === "INVOICE" ? "Tax invoice" : "Credit note"}</h1>
            <dl>{facts.map(([name, value]) => <div key={name} className="flex gap-2"><dt className="shrink-0">{name}:</dt><dd className="font-semibold break-words">{value}</dd></div>)}</dl>
          </div>
        </div>
        <div className="grid grid-cols-1 gap-6 sm:grid-cols-2 print:grid-cols-2">
          <div>
            <h2 className="font-bold">Billed to</h2>
            {buyer.name !== buyer.billing.name && <p className="font-semibold">{buyer.name}</p>}
            <PostalAddress address={buyer.billing} />
            {buyer.gstin && <p>GSTIN: {buyer.gstin}</p>}
          </div>
          <div><h2 className="font-bold">Delivered to</h2><PostalAddress address={buyer.shipping} /></div>
        </div>
        <div role="region" aria-label="Products and tax" tabIndex={0} className="overflow-x-auto print:overflow-visible">
          <table className="w-full border-collapse text-left">
            <caption className="sr-only">Products and tax</caption>
            <thead>
              <tr>
                <th scope="col" className={cell}>Description</th>
                <th scope="col" className={cell}>HSN or SAC</th>
                {["Quantity", "Taxable value", "GST rate", ...taxes.map(({ name }) => name), "Total"].map((name) => <th key={name} scope="col" className={`${cell} text-right`}>{name}</th>)}
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => (
                <tr key={index} className="break-inside-avoid">
                  <td className={cell}>{line.description}</td>
                  <td className={cell}>{line.hsnCode}</td>
                  {/* A credit note for an amount, and not for units, has no quantity. */}
                  <td className={number}>{line.quantity || ""}</td>
                  <td className={number}>{formatPaise(line.taxablePaise)}</td>
                  <td className={number}>{formatRate(line.taxRate)}</td>
                  {taxes.map(({ name, amount, share }) => <td key={name} className={number}>{formatPaise(amount(line))}{share > 1 && <span className="block text-xs">{formatRate(line.taxRate / share)}</span>}</td>)}
                  <td className={number}>{formatPaise(line.totalPaise)}</td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="font-bold">
                <th scope="row" colSpan={3} className={cell}>Total</th>
                <td className={number}>{formatPaise(document.taxablePaise)}</td>
                <td className={cell} />
                {taxes.map(({ name, amount }) => <td key={name} className={number}>{formatPaise(amount(document))}</td>)}
                <td className={number}>{formatPaise(document.totalPaise)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </article>
    </div>
  );
}
