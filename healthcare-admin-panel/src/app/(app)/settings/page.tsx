import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { Tick } from "@/components/ui/tick";
import type { components } from "@/lib/api/schema";
import { api, load } from "@/lib/api/server";
import { GST_STATES } from "@/lib/gst-states";
import { paiseText } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { saveBusinessSettings, saveCheckoutSettings, saveLeadSettings, saveStockSettings } from "./actions";

export const metadata: Metadata = { title: "Settings" };

const grid = "grid gap-4 sm:grid-cols-2";
const heading = "text-lg font-bold";
type Checkout = components["schemas"]["CheckoutSettings"];

function Rupees({ label, name, hint, checkout }: { label: string; name: Extract<keyof Checkout, `${string}Paise`>; hint?: string; checkout: Checkout }) {
  return <FormField label={`${label}, in rupees`} name={`checkout.${name}`} inputMode="decimal" required hint={hint} defaultValue={paiseText(checkout[name])} />;
}

export default async function SettingsPage() {
  const mayChange = (await requireSession()).permissions.includes("settings:update");
  const settings = await load(api.GET("/v1/admin/settings"));
  if (!settings) return <NoAccess />;
  const { stock, business, checkout, leads } = settings;
  const missing = [
    !business.legalName && "legal name",
    !business.gstin && "GSTIN",
    !business.address && "address",
    !business.dispatchState && "state that goods are sent from",
  ].filter(Boolean);
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>Settings</PageTitle>
      {missing.length > 0 && (
        <p role="note" className="rounded-2xl border border-warning bg-surface p-5">
          <strong className="text-warning">No order can be dispatched yet.</strong> Every invoice needs these company details, which are still missing: {missing.join(", ")}.
        </p>
      )}
      {!mayChange && <p className="text-muted">You can look at the settings, but not change them.</p>}
      <fieldset disabled={!mayChange} className="min-w-0 space-y-6">
      <Panel title="Company">
        <ActionForm action={saveBusinessSettings} submitLabel="Save company details" variant="secondary">
          <h3 className={heading}>Printed on invoices</h3>
          <div className={grid}>
            <FormField label="Legal name" name="business.legalName" maxLength={200} defaultValue={business.legalName} />
            <FormField label="GSTIN" name="business.gstin" maxLength={15} defaultValue={business.gstin} />
            <FormSelect label="State that goods are sent from" name="business.dispatchState" defaultValue={business.dispatchState ?? ""} hint="Orders to the same state use CGST and SGST. Other orders use IGST." options={[{ value: "", label: "Not set" }, ...GST_STATES]} />
            <FormField label="FSSAI licence number" name="business.fssaiLicence" maxLength={20} defaultValue={business.fssaiLicence} />
            <FormField label="Email" name="business.email" type="email" maxLength={254} defaultValue={business.email} />
            <FormField label="Phone" name="business.phone" type="tel" maxLength={20} defaultValue={business.phone} />
          </div>
          <FormTextArea label="Address" name="business.address" maxLength={400} defaultValue={business.address} hint="Changes apply to new invoices. Invoices already issued stay as they are." />
          <h3 className={heading}>Bank account for transfers</h3>
          <p className="text-muted">Shown to business customers who pay by bank transfer. Check every digit.</p>
          <div className={grid}>
            <FormField label="Account name" name="business.bankAccountName" maxLength={200} defaultValue={business.bankAccountName} />
            <FormField label="Account number" name="business.bankAccountNumber" inputMode="numeric" autoComplete="off" maxLength={30} defaultValue={business.bankAccountNumber} />
            <FormField label="IFSC" name="business.bankIfsc" maxLength={11} defaultValue={business.bankIfsc} />
            <FormField label="Bank" name="business.bankName" maxLength={120} defaultValue={business.bankName} />
          </div>
          <h3 className={heading}>Complaints</h3>
          <FormField label="Complaints officer: name and contact" name="business.grievanceOfficer" maxLength={300} defaultValue={business.grievanceOfficer} hint="Shown in the store." />
        </ActionForm>
      </Panel>
      <Panel title="Checkout rules">
        {/* The tick box must keep what was chosen when something else in the form is wrong. */}
        <ActionForm action={saveCheckoutSettings} submitLabel="Save checkout rules" variant="secondary" keepValues>
          <h3 className={heading}>Delivery to retail customers, with GST</h3>
          <div className={grid}>
            <Rupees label="Delivery charge" name="retailShippingPaise" checkout={checkout} />
            <Rupees label="Free delivery from" name="freeShippingFromPaise" checkout={checkout} />
          </div>
          <h3 className={heading}>Delivery to businesses, without GST</h3>
          <div className={grid}>
            <Rupees label="First kilogram" name="businessShippingBasePaise" checkout={checkout} />
            <Rupees label="Each further kilogram" name="businessShippingPerKgPaise" checkout={checkout} />
          </div>
          <h3 className={heading}>Payment and returns</h3>
          <Tick name="checkout.codEnabled" label="Offer cash on delivery to retail customers" defaultChecked={checkout.codEnabled} />
          <div className={grid}>
            <Rupees label="Largest cash on delivery order" name="codLimitPaise" checkout={checkout} />
            <Rupees label="Business orders need a quote above" name="quoteAbovePaise" hint="Without GST. This is a starting value, please confirm it." checkout={checkout} />
            <Rupees label="A second person approves refunds above" name="refundApprovalPaise" hint="This is a starting value, please confirm it." checkout={checkout} />
            <FormField label="Hold stock for a bank transfer, in days" name="checkout.bankTransferDays" type="number" min={1} max={15} required defaultValue={checkout.bankTransferDays} />
            <FormField label="Returns accepted after delivery, in days" name="checkout.returnDays" type="number" min={1} max={90} required defaultValue={checkout.returnDays} />
          </div>
        </ActionForm>
      </Panel>
      <Panel title="Stock">
        <p className="text-muted">A batch stops selling at whichever shelf life limit comes first. A category can have its own limits.</p>
        <ActionForm action={saveStockSettings} submitLabel="Save stock settings" variant="secondary">
          <div className={grid}>
            <FormField label="Shelf life to keep, in %" name="stock.minShelfPercent" type="number" min={0} max={90} required defaultValue={stock.minShelfPercent} />
            <FormField label="Shelf life to keep, in days" name="stock.minShelfDays" type="number" min={0} max={365} required defaultValue={stock.minShelfDays} />
            <FormField label="Warn this many days before expiry" name="stock.nearExpiryDays" type="number" min={1} max={730} required defaultValue={stock.nearExpiryDays} />
            <FormField label="Hold stock during checkout, in minutes" name="stock.reservationMinutes" type="number" min={5} max={120} required defaultValue={stock.reservationMinutes} />
          </div>
        </ActionForm>
      </Panel>
      <Panel title="Leads">
        <ActionForm action={saveLeadSettings} submitLabel="Save lead settings" variant="secondary" keepValues>
          <Tick name="leads.fromNewsletter" label="Create a lead for every newsletter sign-up" hint="Off: people who only want the newsletter stay on the newsletter list." defaultChecked={leads.fromNewsletter} />
        </ActionForm>
      </Panel>
      </fieldset>
    </div>
  );
}
