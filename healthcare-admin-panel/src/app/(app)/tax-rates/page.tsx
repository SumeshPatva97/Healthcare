import type { Metadata } from "next";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, formatRate } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addTaxClass, changeTaxRate } from "../pricing/actions";

export const metadata: Metadata = { title: "Tax rates" };

export default async function TaxRatesPage() {
  const session = await requireSession();
  const taxes = await load(api.GET("/v1/admin/tax-rates"));
  if (!taxes) return <NoAccess />;
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Tax rates</PageTitle>
      <p className="text-muted">Confirm every HSN code and rate with your accountant. A new rate starts on its date and never changes earlier invoices.</p>
      {taxes.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No HSN codes yet. A product needs one before it can be sold.</p>}
      <ul className="space-y-4">
        {taxes.data.map((row) => (
          <li key={row.id} className="space-y-3 rounded-2xl border border-line bg-surface p-5">
            <p><strong className="font-mono">{row.hsnCode}</strong> {row.name}: <strong>{row.currentRate === null ? "no rate today" : formatRate(row.currentRate)}</strong></p>
            <ul className="text-sm text-muted">{row.rates.map((rate) => <li key={rate.startsOn}>{formatRate(rate.rateBasisPoints)} from {formatDate(rate.startsOn)}{rate.endsOn && ` to ${formatDate(rate.endsOn)}`}</li>)}</ul>
            {session.permissions.includes("tax:update") && (
              <details>
                <summary className="cursor-pointer font-semibold">Set a new rate</summary>
                <ActionForm action={changeTaxRate} submitLabel="Save new rate" variant="secondary" className="space-y-4 pt-4">
                  <input type="hidden" name="id" value={row.id} />
                  <div className="grid gap-4 sm:grid-cols-2">
                    <FormField label="GST rate in %" name="rateBasisPoints" inputMode="decimal" required />
                    <FormField label="From" name="startsOn" type="date" required />
                  </div>
                </ActionForm>
              </details>
            )}
          </li>
        ))}
      </ul>
      {session.permissions.includes("tax:create") && (
        <Panel title="Add an HSN code">
          <ActionForm action={addTaxClass} submitLabel="Add HSN code" variant="secondary">
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField label="HSN code" name="hsnCode" inputMode="numeric" required maxLength={8} />
              <FormField label="What it covers" name="name" required maxLength={120} />
              <FormField label="GST rate in %" name="rateBasisPoints" inputMode="decimal" required />
              <FormField label="From" name="startsOn" type="date" required />
            </div>
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
