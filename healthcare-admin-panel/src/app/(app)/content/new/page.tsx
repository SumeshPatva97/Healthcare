import type { Metadata } from "next";
import { TitleAndAddress } from "@/components/page-editor/title-and-address";
import { ActionForm, FormSelect } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { requireSession } from "@/lib/session";
import { createPage } from "../actions";

export const metadata: Metadata = { title: "Add a page" };

export default async function NewPage() {
  const session = await requireSession();
  if (!session.permissions.includes("cms:create")) return <NoAccess />;
  return (
    <div className="max-w-2xl space-y-6">
      <PageTitle>Add a page or article</PageTitle>
      <Panel title="Start a draft">
        <ActionForm action={createPage} submitLabel="Create draft" keepValues>
          <FormSelect label="Type" name="kind" required options={[{ value: "ARTICLE", label: "Article" }, { value: "PAGE", label: "Page" }, { value: "POLICY", label: "Policy" }]} />
          <TitleAndAddress />
        </ActionForm>
      </Panel>
    </div>
  );
}
