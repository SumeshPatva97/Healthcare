import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormSelect } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { assignEnquiry, setAnswered } from "./actions";

export const metadata: Metadata = { title: "Enquiries" };
const KINDS = { CONTACT: "Question", PRODUCT: "Product question", FEEDBACK: "Feedback" };

export default async function EnquiriesPage({ searchParams }: PageProps<"/enquiries">) {
  const session = await requireSession();
  const can = (permission: string) => session.permissions.includes(permission);
  const query = listQuery(await searchParams, ["OPEN", "ANSWERED"]);
  const [enquiries, team] = await Promise.all([
    load(api.GET("/v1/admin/enquiries", { params: { query } })),
    can("leads:assign") && can("employees:read") ? load(api.GET("/v1/admin/employees", { params: { query: { status: "ACTIVE", module: "leads", pageSize: 100 } } })) : null,
  ]);
  if (!enquiries) return <NoAccess />;
  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Enquiries</PageTitle>
      <p className="text-muted">Messages from the forms in the store. Answer by email or phone, then mark the message as answered.</p>
      <ListFilters q={query.q} status={query.status} searchLabel="Search by name, email, phone or product" statuses={[{ value: "OPEN", label: "Waiting for an answer" }, { value: "ANSWERED", label: "Answered" }]} />
      {enquiries.data.length === 0 && <p className="rounded-2xl border border-line bg-surface p-10 text-center text-muted">No messages here.</p>}
      <ul className="space-y-4">
        {enquiries.data.map((row) => (
          <li key={row.id} className="space-y-3 rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center gap-3">
              <h2 className="font-bold">{row.name}</h2>
              <Badge>{KINDS[row.kind]}</Badge>
              {row.answeredAt ? <Badge tone="success">Answered</Badge> : <Badge tone="warning">Waiting</Badge>}
            </div>
            <p className="flex flex-wrap gap-x-4 break-all">
              <a href={`mailto:${row.email}`} className={textLink}>{row.email}</a>
              {row.phone && <a href={`tel:${row.phone}`} className={textLink}>{row.phone}</a>}
            </p>
            {row.product && <p>About {can("products:read") ? <Link href={`/products/${row.product.id}`} className={textLink}>{row.product.name}</Link> : row.product.name}</p>}
            <p className="break-words whitespace-pre-line">{row.message}</p>
            <p className="text-sm text-muted">Sent {formatDateTime(row.createdAt)}. Assigned to {row.assignee?.name ?? "nobody"}.</p>
            <div className="flex flex-wrap items-end gap-4">
              {can("leads:update") && (
                <ActionForm action={setAnswered} submitLabel={row.answeredAt ? "Open again" : "Mark as answered"} variant="secondary" className="">
                  <input type="hidden" name="id" value={row.id} />
                  <input type="hidden" name="answered" value={row.answeredAt ? "no" : "yes"} />
                </ActionForm>
              )}
              {team && (
                <ActionForm action={assignEnquiry} submitLabel="Assign" variant="secondary" className="flex flex-wrap items-end gap-3">
                  <input type="hidden" name="id" value={row.id} />
                  <FormSelect label="Employee" name="employeeId" required={false} defaultValue={row.assignee?.id ?? ""} options={[{ value: "", label: "Nobody" }, ...team.data.map(({ id, name }) => ({ value: id, label: name }))]} />
                </ActionForm>
              )}
            </div>
          </li>
        ))}
      </ul>
      <Pager meta={enquiries.meta} query={{ q: query.q, status: query.status }} />
    </div>
  );
}
