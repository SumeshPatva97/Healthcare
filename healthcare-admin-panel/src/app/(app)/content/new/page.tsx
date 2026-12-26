import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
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
        <ActionForm action={createPage} submitLabel="Create draft">
          <FormSelect label="Type" name="kind" required options={[{ value: "ARTICLE", label: "Article" }, { value: "PAGE", label: "Page" }, { value: "POLICY", label: "Policy" }]} />
          <FormField label="Title" name="title" required maxLength={200} />
          <FormField label="Web address" name="slug" required maxLength={160} hint="Small letters, numbers and hyphens, such as benefits-of-whey" />
        </ActionForm>
      </Panel>
    </div>
  );
}
