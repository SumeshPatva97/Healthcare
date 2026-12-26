import type { Metadata } from "next";
import Link from "next/link";
import { ExportForm, PeriodBoxes } from "@/components/export-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Details, NoAccess, Pager, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime } from "@/lib/labels";
import { choice, day, listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { AREAS, areaLabel, aYearAgo, changeLines, happened, PEOPLE, people, recordLink, who } from "./labels";

export const metadata: Metadata = { title: "Audit log" };

const box = "min-h-11 w-full rounded-xl border border-control bg-surface px-3";

function Select({ label, name, value, options }: { label: string; name: string; value?: string; options: { value: string; label: string }[] }) {
  return (
    <label className="block w-full sm:w-56">
      <span className="mb-1.5 block font-semibold">{label}</span>
      <select key={value} name={name} defaultValue={value ?? ""} className={box}>
        <option value="">All</option>
        {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
      </select>
    </label>
  );
}

function matching(raw: Record<string, string | string[] | undefined>, name: string, form: RegExp) {
  const value = raw[name];
  return typeof value === "string" && form.test(value.trim()) ? value.trim() : undefined;
}

export default async function AuditLogPage({ searchParams }: PageProps<"/audit-log">) {
  const session = await requireSession();
  const raw = await searchParams;
  const filters = {
    from: day(raw, "from"),
    to: day(raw, "to"),
    area: choice(raw, "area", AREAS),
    actorType: choice(raw, "actorType", PEOPLE),
    employee: matching(raw, "employee", /^[\da-f-]{36}$/i),
    entityId: matching(raw, "entityId", /^.{1,40}$/),
    action: matching(raw, "action", /^[a-z_]+\.[a-z_]+$/),
  };
  const answer = await api.GET("/v1/admin/audit-logs", { params: { query: { page: listQuery(raw, []).page, ...filters } } });
  // For example a period of two years. The filters stay on the screen, so it can be corrected.
  const problem = answer.response.status === 400 ? (answer.error?.error.fields?.[0]?.message ?? "Check the filters.") : null;
  const list = problem ? null : await load(Promise.resolve(answer));
  if (!problem && !list) return <NoAccess />;

  const may = (permission: string) => session.permissions.includes(permission);
  const employees = may("employees:read") ? await load(api.GET("/v1/admin/employees", { params: { query: { pageSize: 100 } } })) : null;
  const year = aYearAgo();

  return (
    <div className="max-w-4xl space-y-6">
      <PageTitle>Audit log</PageTitle>
      <p className="text-muted">
        Who did what, newest first. Nobody can change or delete these entries. Without dates you see the last 30 days, and a period can be up to one year long.
        {session.role !== "superadmin" && " Some details about Superadmins are shown only to Superadmins."}
      </p>
      <form className="flex flex-wrap items-end gap-3">
        <PeriodBoxes from={filters.from} to={filters.to} />
        <Select label="Area" name="area" value={filters.area} options={AREAS.map((area) => ({ value: area, label: areaLabel(area) })).sort((a, b) => a.label.localeCompare(b.label))} />
        <Select label="Done by" name="actorType" value={filters.actorType} options={PEOPLE.map((value) => ({ value, label: people[value] }))} />
        {employees && <Select label="Employee" name="employee" value={filters.employee} options={employees.data.map(({ id, name }) => ({ value: id, label: name }))} />}
        {filters.action && <Select label="Kind of entry" name="action" value={filters.action} options={[{ value: filters.action, label: happened(filters.action) }]} />}
        <label className="block w-full flex-1 basis-60">
          <span className="mb-1.5 block font-semibold">ID of a record</span>
          <input name="entityId" defaultValue={filters.entityId} maxLength={40} className={box} />
        </label>
        <Button type="submit" variant="secondary">Show</Button>
      </form>

      {problem && <p role="alert" className="text-danger">{problem}</p>}
      {list && (
        <>
          <p className="text-muted">
            {list.meta.more
              ? `More than ${list.meta.total.toLocaleString("en-IN")} entries. The newest are listed here. Choose a shorter period to see the others.`
              : `${list.meta.total.toLocaleString("en-IN")} ${list.meta.total === 1 ? "entry" : "entries"}`}
          </p>
          {list.data.length > 0 && (
            <ol className="divide-y divide-line rounded-2xl border border-line bg-surface">
              {list.data.map((entry) => {
                const link = recordLink(entry, session.permissions);
                const changes = changeLines(entry.changes);
                return (
                  <li key={entry.id} className="px-4 py-3 break-words">
                    <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                      <p className="font-semibold">{happened(entry.action)}</p>
                      <time dateTime={entry.at} className="text-sm text-muted">{formatDateTime(entry.at)}</time>
                    </div>
                    <p className="flex flex-wrap items-center gap-x-4 gap-y-1">
                      <span className="text-muted">{who(entry.actor)}</span>
                      {link && <Link href={link.href} className={`${textLink} inline-flex min-h-11 items-center`}>{link.label}</Link>}
                      {/* The permission matrix asks to highlight this. */}
                      {entry.action === "refund.self_approved" && <Badge tone="warning">No second person</Badge>}
                    </p>
                    <details>
                      <summary className="min-h-11 cursor-pointer content-center text-sm font-semibold">Details</summary>
                      <div className="space-y-4 pt-1 pb-2">
                        {changes.length > 0 && <ul className="space-y-1">{changes.map((line) => <li key={line}>{line}</li>)}</ul>}
                        <Details
                          items={[
                            ["Record ID", entry.entity.id ?? "None"],
                            ...(entry.actor.type === "CUSTOMER" ? [["Customer ID", entry.actor.id] as [string, string | null]] : []),
                            ["Request ID", entry.requestId ?? "None"],
                            ["Internet address", entry.ip ?? "Not shown or not known"],
                            ["Browser", entry.userAgent ?? "Not shown or not known"],
                          ]}
                        />
                        <p className="flex flex-wrap gap-x-6">
                          {entry.entity.id && <Link href={`/audit-log?${new URLSearchParams({ entityId: entry.entity.id, from: year })}`} className={`${textLink} inline-flex min-h-11 items-center`}>This record in the last year</Link>}
                          <Link href={`/audit-log?${new URLSearchParams({ action: entry.action })}`} className={`${textLink} inline-flex min-h-11 items-center`}>Entries of this kind</Link>
                        </p>
                      </div>
                    </details>
                  </li>
                );
              })}
            </ol>
          )}
          <Pager meta={list.meta} query={filters} />
          {may("audit:export") && (
            <Panel title="Download">
              <p className="text-muted">A file of the entries you see now, with up to 20,000 rows. The download is written to the audit log too.</p>
              <ExportForm action="/audit-log/export">
                {Object.entries(filters).map(([name, value]) => value && <input key={name} type="hidden" name={name} value={value} />)}
              </ExportForm>
            </Panel>
          )}
        </>
      )}
    </div>
  );
}
