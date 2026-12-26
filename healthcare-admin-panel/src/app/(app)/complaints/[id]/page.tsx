import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Details, NoAccess, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime, words } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { addNote, answer, assignComplaint, settle } from "../actions";
import { complaintStatus, deadline } from "../labels";

export const metadata: Metadata = { title: "Complaint" };

export default async function ComplaintPage({ params }: PageProps<"/complaints/[id]">) {
  const [session, { id }] = [await requireSession(), await params];
  const complaint = await load(api.GET("/v1/admin/grievances/{id}", { params: { path: { id } } }));
  if (!complaint) return <NoAccess />;
  const can = (permission: string) => session.permissions.includes(permission);
  const team = can("complaints:assign") && can("employees:read") ? await load(api.GET("/v1/admin/employees", { params: { query: { status: "ACTIVE", module: "complaints", pageSize: 100 } } })) : null;
  const { status, order } = complaint;
  const hiddenId = <input type="hidden" name="id" value={complaint.id} />;

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={complaintStatus[status].tone}>{complaintStatus[status].label}</Badge>}>Complaint {complaint.number}</PageTitle>
      <p className={complaint.overdue ? "font-semibold text-danger" : "text-muted"}>{deadline(complaint)}</p>
      <Panel title={complaint.subject}>
        <Details
          items={[
            ["From", `${complaint.name}${complaint.registered ? "" : " (guest)"}`],
            ["About", words(complaint.category)],
            ["Email", <a key="email" href={`mailto:${complaint.email}`} className={textLink}>{complaint.email}</a>],
            ["Phone", complaint.phone && <a key="phone" href={`tel:${complaint.phone}`} className={textLink}>{complaint.phone}</a>],
            ["Order", order && (can("orders:read") ? <Link key="order" href={`/orders/${order.id}`} className={textLink}>{order.number}</Link> : order.number)],
            ["Received", formatDateTime(complaint.createdAt)],
            ["Assigned to", complaint.assignee?.name ?? "Nobody"],
          ]}
        />
      </Panel>

      <Panel title="Conversation">
        <ol className="space-y-4">
          {complaint.messages.map((message, index) => (
            <li key={index} className={`rounded-xl border p-4 ${message.internal ? "border-dashed border-control bg-raised" : "border-line"}`}>
              <p className="flex flex-wrap items-center gap-2 font-semibold">
                {message.staff ?? complaint.name}
                {message.internal ? <Badge tone="warning">Internal note</Badge> : message.staff && <Badge>Our answer</Badge>}
              </p>
              <p className="text-sm text-muted">{formatDateTime(message.createdAt)}</p>
              <p className="mt-2 break-words whitespace-pre-line">{message.body}</p>
            </li>
          ))}
        </ol>
      </Panel>

      {can("complaints:update") && (
        <>
          <Panel title="Answer">
            <p className="text-muted">We email a link to the answer to {complaint.email}.</p>
            <ActionForm action={answer} submitLabel="Send answer">
              {hiddenId}
              <FormTextArea label="Your answer" name="body" required rows={5} maxLength={3000} />
            </ActionForm>
          </Panel>
          <Panel title="Internal note">
            <ActionForm action={addNote} submitLabel="Save note" variant="secondary">
              {hiddenId}
              <FormTextArea label="Note, for staff only" name="body" required maxLength={3000} />
            </ActionForm>
          </Panel>
          {status !== "RESOLVED" && (
            <Panel title="Settle">
              <p className="text-muted">Send a final answer and close the complaint. A new reply from the customer opens it again.</p>
              <ActionForm action={settle} submitLabel="Settle complaint">
                {hiddenId}
                <FormTextArea label="Final answer, sent to the customer" name="body" required rows={5} maxLength={3000} />
              </ActionForm>
            </Panel>
          )}
        </>
      )}
      {team && (
        <Panel title="Assign">
          <ActionForm action={assignComplaint} submitLabel="Save assignment" variant="secondary">
            {hiddenId}
            <FormSelect label="Employee" name="employeeId" defaultValue={complaint.assignee?.id ?? ""} options={[{ value: "", label: "Nobody" }, ...team.data.map(({ id: value, name }) => ({ value, label: name }))]} />
          </ActionForm>
        </Panel>
      )}
    </div>
  );
}
