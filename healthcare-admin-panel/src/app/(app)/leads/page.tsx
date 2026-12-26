import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { linkButton, ListFilters, NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDate, leadSource, leadStatus } from "@/lib/labels";
import { choice, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { reminder } from "./labels";

export const metadata: Metadata = { title: "Leads" };

const STATUSES = Object.keys(leadStatus) as (keyof typeof leadStatus)[];
const SOURCES = Object.keys(leadSource) as (keyof typeof leadSource)[];

export default async function LeadsPage({ searchParams }: PageProps<"/leads">) {
  const [session, raw] = [await requireSession(), await searchParams];
  const query = {
    ...listQuery(raw, STATUSES),
    source: choice(raw, "source", SOURCES),
    assigned: choice(raw, "assigned", ["me", "none"] as const),
    waiting: choice(raw, "waiting", ["true"] as const),
    followUp: choice(raw, "followUp", ["due", "planned"] as const),
  };
  const leads = await load(api.GET("/v1/admin/leads", { params: { query } }));
  if (!leads) return <NoAccess />;
  const { q, status, source, assigned, waiting, followUp } = query;
  return (
    <div className="space-y-6">
      <PageTitle action={session.permissions.includes("leads:create") && <Link href="/leads/new" className={linkButton}>Add lead</Link>}>Leads</PageTitle>
      <ListFilters
        q={q}
        status={status}
        searchLabel="Search by name, email, phone or company"
        statuses={STATUSES.map((value) => ({ value, label: leadStatus[value].label }))}
        more={[
          { name: "source", label: "Came through", value: source, options: SOURCES.map((value) => ({ value, label: leadSource[value] })) },
          { name: "assigned", label: "Assigned to", value: assigned, options: [{ value: "me", label: "Me" }, { value: "none", label: "Nobody" }] },
          { name: "waiting", label: "Answer", value: waiting, options: [{ value: "true", label: "Waiting for an answer" }] },
          { name: "followUp", label: "Reminder", value: followUp, options: [{ value: "due", label: "Due now" }, { value: "planned", label: "Planned" }] },
        ]}
      />
      <ListExport list="leads" session={session} />
      <DataTable
        caption="Leads"
        rows={leads.data}
        rowKey={(row) => row.id}
        empty="No leads here."
        columns={[
          { header: "Lead", cell: (row) => <><Link href={`/leads/${row.id}`} className={`${textLink} break-words`}>{row.name}</Link>{row.company && <span className="block max-w-80 break-words">{row.company}</span>}</> },
          { header: "Came through", cell: (row) => <>{leadSource[row.source]}{row.product && <span className="block max-w-80 break-words text-sm text-muted">{row.product.name}</span>}</> },
          { header: "Status", cell: (row) => <span className="flex flex-wrap gap-2"><Badge tone={leadStatus[row.status].tone}>{leadStatus[row.status].label}</Badge>{row.waitingSince && <Badge tone="warning">Waiting for an answer</Badge>}</span> },
          { header: "Reminder", cell: ({ followUpAt }) => { const next = reminder(followUpAt); return next ? <span className={next.overdue ? "font-semibold text-danger" : ""}>{next.text}</span> : <span className="text-muted">None</span>; } },
          { header: "Assigned to", cell: (row) => row.assignee?.name ?? <span className="text-muted">Nobody</span> },
          { header: "Received", cell: (row) => formatDate(row.createdAt) },
        ]}
      />
      <Pager meta={leads.meta} query={{ q, status, source, assigned, waiting, followUp }} />
    </div>
  );
}
