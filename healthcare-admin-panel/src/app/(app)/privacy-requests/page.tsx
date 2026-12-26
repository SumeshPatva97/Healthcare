import type { Metadata } from "next";
import { ActionForm, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Details, linkButton, ListFilters, NoAccess, Pager, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, requestStatus, words } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { closeRequest } from "./actions";

export const metadata: Metadata = { title: "Data requests" };

const STATUSES = ["OPEN", "COMPLETED", "REJECTED"] as const;
const guidance = {
  ACCESS: "Download the file, send it to the email address above, which this person has confirmed, and then close the request as completed.",
  CORRECTION: "Correct the details, or explain how the person can do it in their account.",
  DELETION: "Completing this removes their name, email, phone and addresses for good. It cannot be undone.",
};

export default async function PrivacyRequestsPage({ searchParams }: PageProps<"/privacy-requests">) {
  const { page, status } = listQuery(await searchParams, STATUSES);
  const result = await load(api.GET("/v1/admin/privacy-requests", { params: { query: { page, status } } }));
  if (!result) return <NoAccess />;
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>Data requests</PageTitle>
      <p className="text-muted">Customers can ask to see, correct or delete their personal details. The most urgent requests come first.</p>
      <ListFilters status={status} statuses={STATUSES.map((value) => ({ value, label: requestStatus[value].label }))} />
      {result.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No requests here.</p>}
      {result.data.map((request) => (
        <Panel key={request.id} title={`${words(request.type)}: ${request.customer.name}`}>
          <Badge tone={requestStatus[request.status].tone}>{requestStatus[request.status].label}</Badge>
          <Details
            items={[
              ["Email", request.customer.email],
              ["Asked on", formatDate(request.createdAt)],
              ["Answer by", formatDate(request.dueAt)],
              ["Details", request.details ?? "None"],
              ...(request.resolution ? [["Our answer", request.resolution] as [string, string]] : []),
            ]}
          />
          {request.status === "OPEN" && (
            <>
              <p className="text-muted">{guidance[request.type]}</p>
              {request.type === "ACCESS" && <a href={`/privacy-requests/${request.id}/copy`} className={linkButton}>Download the copy (Excel)</a>}
              <ActionForm action={closeRequest} submitLabel="Close request" variant={request.type === "DELETION" ? "danger" : "primary"}>
                <input type="hidden" name="id" value={request.id} />
                <FormSelect label="Outcome" name="status" required defaultValue="" options={[{ value: "", label: "Choose" }, { value: "COMPLETED", label: "Completed" }, { value: "REJECTED", label: "Rejected" }]} />
                <FormTextArea label="Answer, emailed to the customer" name="resolution" required maxLength={1000} />
              </ActionForm>
            </>
          )}
        </Panel>
      ))}
      <Pager meta={result.meta} query={{ status }} />
    </div>
  );
}
