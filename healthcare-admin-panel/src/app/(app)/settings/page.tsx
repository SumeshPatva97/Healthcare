import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { GST_STATES } from "@/lib/gst-states";
import { saveBusinessSettings, saveStockSettings } from "./actions";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  const settings = await load(api.GET("/v1/admin/settings"));
  if (!settings) return <NoAccess />;
  const { stock, business } = settings;
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>Settings</PageTitle>
      <Panel title="Business">
        <ActionForm action={saveBusinessSettings} submitLabel="Save business settings" variant="secondary">
          <FormSelect label="State that goods are sent from" name="business.dispatchState" defaultValue={business.dispatchState ?? ""} hint="Orders to the same state use CGST and SGST. Other orders use IGST." options={[{ value: "", label: "Not set" }, ...GST_STATES]} />
        </ActionForm>
      </Panel>
      <Panel title="Stock">
        <p className="text-muted">A batch stops selling at whichever shelf life limit comes first. A category can have its own limits.</p>
        <ActionForm action={saveStockSettings} submitLabel="Save stock settings" variant="secondary">
          <div className="grid gap-4 sm:grid-cols-2">
            <FormField label="Shelf life to keep, in %" name="stock.minShelfPercent" type="number" min={0} max={90} required defaultValue={stock.minShelfPercent} />
            <FormField label="Shelf life to keep, in days" name="stock.minShelfDays" type="number" min={0} max={365} required defaultValue={stock.minShelfDays} />
            <FormField label="Warn this many days before expiry" name="stock.nearExpiryDays" type="number" min={1} max={730} required defaultValue={stock.nearExpiryDays} />
            <FormField label="Hold stock during checkout, in minutes" name="stock.reservationMinutes" type="number" min={5} max={120} required defaultValue={stock.reservationMinutes} />
          </div>
        </ActionForm>
      </Panel>
    </div>
  );
}
