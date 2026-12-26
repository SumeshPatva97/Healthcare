import type { Metadata } from "next";
import { ActionForm, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { leadSource } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addLead } from "../actions";
import { AddAnyway } from "../add-anyway";
import { ContactFields } from "../fields";

export const metadata: Metadata = { title: "Add a lead" };
const SOURCES = ["PHONE", "WALK_IN", "REFERRAL", "EVENT", "OTHER"] as const;

export default async function NewLeadPage() {
  const { permissions } = await requireSession();
  if (!permissions.includes("leads:create")) return <NoAccess />;
  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle>Add a lead</PageTitle>
      <Panel title="Details">
        <ActionForm action={addLead} submitLabel="Add lead" keepValues>
          <FormSelect label="How they reached us" name="source" required options={SOURCES.map((value) => ({ value, label: leadSource[value] }))} />
          <ContactFields mayReadProducts={permissions.includes("products:read")} />
          <FormTextArea label="Note, for staff only" name="note" rows={5} maxLength={3000} />
          <AddAnyway />
        </ActionForm>
      </Panel>
    </div>
  );
}
