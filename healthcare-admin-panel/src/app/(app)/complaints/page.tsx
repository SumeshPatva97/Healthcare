import type { Metadata } from "next";
import Link from "next/link";
import { ListExport } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { NoAccess, Pager, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { words } from "@/lib/labels";
import { choice, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { complaintStatus, deadline } from "./labels";

export const metadata: Metadata = { title: "Complaints" };

const STATUSES = ["OPEN", "ACKNOWLEDGED", "RESOLVED"] as const;
const box = "min-h-11 w-full rounded-xl border border-control bg-surface px-3";

export default async function ComplaintsPage({ searchParams }: PageProps<"/complaints">) {
  const session = await requireSession();
  const raw = await searchParams;
  const query = { ...listQuery(raw, STATUSES), overdue: choice(raw, "overdue", ["true"] as const), assigned: choice(raw, "assigned", ["me", "none"] as const) };
  const complaints = await load(api.GET("/v1/admin/grievances", { params: { query } }));
  if (!complaints) return <NoAccess />;
  const { q, status, overdue, assigned } = query;
  return (
    <div className="space-y-6">
      <PageTitle>Complaints</PageTitle>
      <p className="text-muted">The law asks for an answer within 48 hours and a solution within one month. The most urgent complaints come first.</p>
      <form className="flex flex-wrap items-end gap-3">
        <label className="block w-full flex-1 basis-60">
          <span className="mb-1.5 block font-semibold">Search by number, name, email, subject or order</span>
          <input type="search" name="q" defaultValue={q} maxLength={100} className={box} />
        </label>
        <label className="block">
          <span className="mb-1.5 block font-semibold">Status</span>
          <select key={status} name="status" defaultValue={status ?? ""} className={box}>
            <option value="">All</option>
            {STATUSES.map((value) => <option key={value} value={value}>{complaintStatus[value].label}</option>)}
          </select>
        </label>
        <label className="block">
          <span className="mb-1.5 block font-semibold">Assigned to</span>
          <select key={assigned} name="assigned" defaultValue={assigned ?? ""} className={box}>
            <option value="">Anyone</option>
            <option value="me">Me</option>
            <option value="none">Nobody</option>
          </select>
        </label>
        <label className="flex min-h-11 items-center gap-3">
          <input type="checkbox" name="overdue" value="true" defaultChecked={overdue === "true"} className="size-5 shrink-0 accent-accent" />
          Only overdue
        </label>
        <button type="submit" className="min-h-11 rounded-xl border border-control bg-surface px-5 font-semibold hover:bg-raised">Show</button>
      </form>
      <ListExport list="complaints" session={session} />
      <DataTable
        caption="Complaints"
        rows={complaints.data}
        rowKey={(row) => row.id}
        empty="No complaints here."
        columns={[
          { header: "Complaint", cell: (row) => <><Link href={`/complaints/${row.id}`} className={textLink}>{row.number}</Link><span className="block max-w-80 break-words">{row.subject}</span></> },
          { header: "From", cell: (row) => <span className="break-words">{row.name}</span> },
          { header: "About", cell: (row) => words(row.category) },
          { header: "Status", cell: (row) => <Badge tone={complaintStatus[row.status].tone}>{complaintStatus[row.status].label}</Badge> },
          { header: "Deadline", cell: (row) => <span className={row.overdue ? "font-semibold text-danger" : ""}>{deadline(row)}</span> },
          { header: "Assigned to", cell: (row) => row.assignee?.name ?? <span className="text-muted">Nobody</span> },
        ]}
      />
      <Pager meta={complaints.meta} query={{ q, status, overdue, assigned }} />
    </div>
  );
}
