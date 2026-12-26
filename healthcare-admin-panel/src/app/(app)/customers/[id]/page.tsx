import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { Details, NoAccess, PageTitle, Panel, Reveal, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { businessStatus, formatDate, formatDateTime, formatPaise, leadSource, leadStatus, orderStatus, words } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { complaintStatus } from "../../complaints/labels";
import { block, unblock } from "../actions";
import { customerStatus } from "../labels";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: PageProps<"/customers/[id]">) {
  const [session, { id }] = [await requireSession(), await params];
  const customer = await load(api.GET("/v1/admin/customers/{id}", { params: { path: { id } } }));
  if (!customer) return <NoAccess />;
  // The API sends null for the parts this employee may not open.
  const { status, businesses, orders, orderCount, leads, complaints, spentPaise } = customer;
  const hiddenId = <input type="hidden" name="id" value={customer.id} />;

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle action={<Badge tone={customerStatus[status].tone}>{customerStatus[status].label}</Badge>}>{customer.name}</PageTitle>
      <p className="text-muted">You see the orders, leads and complaints that you may open.</p>
      <Panel title="Details">
        <Details
          items={[
            ["Email", <><a href={`mailto:${customer.email}`} className={textLink}>{customer.email}</a>{!customer.emailVerified && " (not confirmed)"}</>],
            ["Phone", customer.phone && <><a href={`tel:${customer.phone}`} className={textLink}>{customer.phone}</a>{!customer.phoneVerified && " (not confirmed)"}</>],
            ["Buys for", customer.business ?? "Themselves"],
            ["Joined", formatDate(customer.createdAt)],
            ["Last login", customer.lastLoginAt ? formatDateTime(customer.lastLoginAt) : "Never"],
            ...(spentPaise === null ? [] : [["Paid, minus refunds", formatPaise(spentPaise)] as [string, string]]),
          ]}
        />
      </Panel>

      {businesses && businesses.length > 0 && (
        <Panel title="Businesses">
          <DataTable
            caption="Businesses"
            rows={businesses}
            rowKey={(row) => row.id}
            empty=""
            columns={[
              { header: "Business", cell: (row) => <Link href={`/organisations/${row.id}`} className={textLink}>{row.name}</Link> },
              { header: "Role", cell: (row) => words(row.role) },
              { header: "Status", cell: (row) => <Badge tone={businessStatus[row.status].tone}>{businessStatus[row.status].label}</Badge> },
            ]}
          />
        </Panel>
      )}
      {orders && (
        <Panel title="Orders">
          <DataTable
            caption="Orders"
            rows={orders}
            rowKey={(row) => row.id}
            empty="No orders."
            columns={[
              { header: "Order", cell: (row) => <Link href={`/orders/${row.id}`} className={textLink}>{row.number}</Link> },
              { header: "Placed", cell: (row) => formatDateTime(row.createdAt) },
              { header: "Status", cell: (row) => <Badge tone={orderStatus[row.status].tone}>{orderStatus[row.status].label}</Badge> },
              { header: "Total", align: "right", cell: (row) => formatPaise(row.totalPaise) },
            ]}
          />
          {(orderCount ?? 0) > orders.length && <p className="text-sm text-muted">The newest {orders.length} of {orderCount} orders.</p>}
        </Panel>
      )}
      {leads && (
        <Panel title="Leads">
          <DataTable
            caption="Leads"
            rows={leads}
            rowKey={(row) => row.id}
            empty="No leads."
            columns={[
              { header: "Lead", cell: (row) => <Link href={`/leads/${row.id}`} className={textLink}>{leadSource[row.source]}</Link> },
              { header: "Received", cell: (row) => formatDateTime(row.createdAt) },
              { header: "Status", cell: (row) => <Badge tone={leadStatus[row.status].tone}>{leadStatus[row.status].label}</Badge> },
            ]}
          />
        </Panel>
      )}
      {complaints && (
        <Panel title="Complaints">
          <DataTable
            caption="Complaints"
            rows={complaints}
            rowKey={(row) => row.id}
            empty="No complaints."
            columns={[
              { header: "Complaint", cell: (row) => <><Link href={`/complaints/${row.id}`} className={textLink}>{row.number}</Link><span className="block text-sm text-muted">{row.subject}</span></> },
              { header: "Received", cell: (row) => formatDateTime(row.createdAt) },
              { header: "Status", cell: (row) => <Badge tone={complaintStatus[row.status].tone}>{complaintStatus[row.status].label}</Badge> },
            ]}
          />
        </Panel>
      )}

      {session.permissions.includes("customers:update") && (
        <Panel title="Access">
          {status === "ACTIVE" ? (
            <Reveal title="Block this customer">
              <p className="text-muted">They are logged out everywhere and cannot log in or choose a new password. Orders they have placed go on as usual. We do not send them a message.</p>
              <ActionForm action={block} submitLabel="Block customer" variant="danger">
                {hiddenId}
                <FormTextArea label="Reason, kept in the audit log" name="reason" required maxLength={500} />
              </ActionForm>
            </Reveal>
          ) : (
            <>
              <p className="text-muted">This customer cannot log in. After unblocking they can use their password again.</p>
              <ActionForm action={unblock} submitLabel="Unblock customer" variant="secondary">{hiddenId}</ActionForm>
            </>
          )}
        </Panel>
      )}
    </div>
  );
}
