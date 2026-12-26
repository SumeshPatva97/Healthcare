import type { Metadata } from "next";
import { ActionForm, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { businessStatus, formatDateTime, words } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { setBusinessPriceList } from "../../pricing/actions";
import { approve, assign, close, reject, requestInformation, suspend } from "../actions";

export const metadata: Metadata = { title: "Business account" };

export default async function OrganisationPage({ params }: PageProps<"/organisations/[id]">) {
  const session = await requireSession();
  const { id } = await params;
  const business = await load(api.GET("/v1/admin/organisations/{id}", { params: { path: { id } } }));
  if (!business) return <NoAccess />;

  const can = (permission: string) => session.permissions.includes(permission);
  const canList = can("organisations:assign") && can("employees:read");
  const team = canList ? await load(api.GET("/v1/admin/employees", { params: { query: { status: "ACTIVE", module: "organisations", pageSize: 100 } } })) : null;
  const { status } = business;
  const lists = can("pricing:update") && status === "APPROVED" ? await load(api.GET("/v1/admin/price-lists")) : null;
  const waiting = status === "SUBMITTED" || status === "INFO_REQUESTED";
  const hiddenId = <input type="hidden" name="id" value={business.id} />;

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={businessStatus[status].tone}>{businessStatus[status].label}</Badge>}>{business.legalName}</PageTitle>
      <Panel title="Business">
        <Details
          items={[
            ["GSTIN", <span key="gstin" className="font-mono">{business.gstin}</span>],
            ["Type", words(business.businessType)],
            ["Contact", business.contactName],
            ["Phone", business.contactPhone],
            ["Applied", formatDateTime(business.submittedAt)],
            ["Assigned to", business.assignee?.name ?? "Nobody"],
          ]}
        />
      </Panel>

      <Panel title="Documents">
        <DataTable
          caption="Documents"
          rows={business.documents}
          rowKey={(row) => row.id}
          empty="No documents yet. A GST certificate is needed before approval."
          columns={[
            { header: "Document", cell: (row) => words(row.kind) },
            // A plain link: the address downloads a file and is not a page.
            { header: "File", cell: (row) => <a href={`/organisations/${business.id}/documents/${row.id}`} className={textLink}>{row.fileName}</a> },
            { header: "Size", align: "right", cell: (row) => `${Math.max(1, Math.round(row.sizeBytes / 1024))} KB` },
          ]}
        />
        <p className="text-sm text-muted">Every download is recorded.</p>
      </Panel>

      {can("organisations:approve") && (waiting || status === "SUSPENDED") && (
        <Panel title={status === "SUSPENDED" ? "Bring back" : "Approve"}>
          <p className="text-muted">Check the GSTIN on the GST portal and compare it with the certificate. Business prices are visible as soon as you approve.</p>
          <ActionForm action={approve} submitLabel="Approve business">
            {hiddenId}
            {/* The API refuses when the business has changed since this page was opened. */}
            <input type="hidden" name="version" value={business.version} />
            <FormTextArea label="Message to the applicant" name="note" maxLength={1000} />
          </ActionForm>
        </Panel>
      )}
      {can("organisations:update") && status === "SUBMITTED" && (
        <Panel title="Ask for more information">
          <ActionForm action={requestInformation} submitLabel="Send request" variant="secondary">
            {hiddenId}
            <FormTextArea label="What do you need?" name="note" required maxLength={1000} />
          </ActionForm>
        </Panel>
      )}
      {can("organisations:approve") && waiting && (
        <Panel title="Reject">
          <ActionForm action={reject} submitLabel="Reject application" variant="danger">
            {hiddenId}
            <FormTextArea label="Reason, shown to the applicant" name="note" required maxLength={1000} />
          </ActionForm>
        </Panel>
      )}
      {can("organisations:approve") && status === "APPROVED" && (
        <Panel title="Suspend">
          <p className="text-muted">Business prices stop at once for everyone in this business.</p>
          <ActionForm action={suspend} submitLabel="Suspend business" variant="danger">
            {hiddenId}
            <FormTextArea label="Reason, shown to the business" name="note" required maxLength={1000} />
          </ActionForm>
        </Panel>
      )}
      {can("organisations:approve") && status === "SUSPENDED" && (
        <Panel title="Close for good">
          <p className="text-muted">This cannot be undone. The GSTIN becomes free for a new application, and the orders and invoices stay.</p>
          <ActionForm action={close} submitLabel="Close business" variant="danger">
            {hiddenId}
            <FormTextArea label="Reason, shown to the business" name="note" required maxLength={1000} />
          </ActionForm>
        </Panel>
      )}
      {team && (
        <Panel title="Assign">
          <ActionForm action={assign} submitLabel="Save assignment" variant="secondary">
            {hiddenId}
            <FormSelect label="Employee" name="employeeId" defaultValue={business.assignee?.id ?? ""} options={[{ value: "", label: "Nobody" }, ...team.data.map((person) => ({ value: person.id, label: person.name }))]} />
          </ActionForm>
        </Panel>
      )}

      {lists && (
        <Panel title="Prices">
          <ActionForm action={setBusinessPriceList} submitLabel="Save price list" variant="secondary">
            {hiddenId}
            <FormSelect label="Price list" name="priceListId" defaultValue={business.priceListId ?? ""} options={[{ value: "", label: "Default wholesale prices" }, ...lists.data.filter(({ kind, isDefault }) => kind === "WHOLESALE" && !isDefault).map((list) => ({ value: list.id, label: list.name }))]} />
          </ActionForm>
        </Panel>
      )}

      <Panel title="People">
        <DataTable
          caption="People"
          rows={business.members}
          rowKey={(row) => row.email}
          empty="Nobody yet."
          columns={[
            { header: "Name", cell: (row) => row.name },
            { header: "Email", cell: (row) => row.email },
            { header: "Role", cell: (row) => words(row.role) },
            { header: "Status", cell: (row) => words(row.status) },
          ]}
        />
      </Panel>
      <Panel title="History">
        {business.reviews.length === 0 && <p className="text-muted">No decisions yet.</p>}
        <ol className="space-y-4">
          {business.reviews.map((review) => (
            <li key={review.createdAt} className="border-l-2 border-line pl-4">
              <p className="font-semibold">{businessStatus[review.status].label}</p>
              <p className="text-sm text-muted">{review.by}, {formatDateTime(review.createdAt)}</p>
              {review.note && <p className="mt-1 whitespace-pre-line">{review.note}</p>}
            </li>
          ))}
        </ol>
      </Panel>
    </div>
  );
}
