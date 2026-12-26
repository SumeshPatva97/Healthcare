import { Address, stateName } from "@/components/address";
import type { components } from "@/lib/api/schema";
import { formatDate, formatRate } from "@/lib/labels";

const cell = "border border-black px-2 py-1.5 align-top";
const number = `${cell} text-right tabular-nums whitespace-nowrap`;
const money = new Intl.NumberFormat("en-IN", { minimumFractionDigits: 2 });
/** Tax documents always show both digits of the paise. */
const amount = (paise: number) => money.format(paise / 100);

/** A GST invoice or credit note, for the screen and for paper. */
export function TaxDocument({ document }: { document: components["schemas"]["TaxDocument"] }) {
  const { seller, buyer, interState, lines } = document;
  const taxes = interState ? (["igstPaise"] as const) : (["cgstPaise", "sgstPaise"] as const);
  const names = { cgstPaise: "CGST", sgstPaise: "SGST", igstPaise: "IGST" };
  const credit = document.kind === "CREDIT_NOTE";
  return (
    <article className="space-y-6 text-sm">
      <header className="flex flex-wrap justify-between gap-6">
        <div>
          <h1 className="text-2xl font-bold">{credit ? "Credit note" : "Tax invoice"}</h1>
          <p>Number: <strong>{document.number}</strong></p>
          <p>Date: {formatDate(document.issuedOn)}</p>
          {document.against && <p>For invoice {document.against.number} of {formatDate(document.against.issuedOn)}</p>}
          <p>Order: {document.orderNumber}</p>
          <p>Place of supply: {stateName(document.placeOfSupply)} ({document.placeOfSupply})</p>
        </div>
        <div className="max-w-xs">
          <h2 className="font-bold">{seller.legalName}</h2>
          <p className="whitespace-pre-line">{seller.address}</p>
          <p>{stateName(seller.stateCode)} ({seller.stateCode})</p>
          <p>GSTIN: {seller.gstin}</p>
          {seller.fssaiLicence && <p>FSSAI licence: {seller.fssaiLicence}</p>}
          <p>{[seller.email, seller.phone].filter(Boolean).join(", ")}</p>
        </div>
      </header>
      <div className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <div>
          <h2 className="font-bold">Bill to</h2>
          {buyer.name !== buyer.billing.name && <p>{buyer.name}</p>}
          <Address {...buyer.billing} />
          {buyer.gstin && <p>GSTIN: {buyer.gstin}</p>}
        </div>
        <div><h2 className="font-bold">Deliver to</h2><Address {...buyer.shipping} /></div>
      </div>
      <div role="region" aria-label="Lines" tabIndex={0} className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse">
          <caption className="sr-only">Lines, in rupees</caption>
          <thead>
            <tr>
              <th scope="col" className={`${cell} text-left`}>Description</th>
              <th scope="col" className={`${cell} text-left`}>HSN or SAC</th>
              {["Units", "Taxable value", "GST rate", ...taxes.map((tax) => names[tax]), "Total"].map((name) => <th key={name} scope="col" className={number}>{name}</th>)}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, index) => (
              <tr key={index} className="break-inside-avoid">
                <td className={cell}>{line.description}</td>
                <td className={cell}>{line.hsnCode}</td>
                {/* A credit note over an amount has no units. */}
                <td className={number}>{line.quantity || ""}</td>
                <td className={number}>{amount(line.taxablePaise)}</td>
                <td className={number}>{formatRate(line.taxRate)}</td>
                {taxes.map((tax) => <td key={tax} className={number}>{amount(line[tax])}</td>)}
                <td className={number}>{amount(line.totalPaise)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-bold">
              <th scope="row" colSpan={3} className={`${cell} text-left`}>Total in rupees</th>
              <td className={number}>{amount(document.taxablePaise)}</td>
              <td className={cell} />
              {taxes.map((tax) => <td key={tax} className={number}>{amount(document[tax])}</td>)}
              <td className={number}>{amount(document.totalPaise)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {document.against && <p>Reason: {document.against.reason}</p>}
      <p>Tax is not payable on reverse charge.</p>
    </article>
  );
}
