import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { BarChart, formatValue } from "@/components/ui/bar-chart";
import { Button } from "@/components/ui/button";
import { DataTable } from "@/components/ui/data-table";
import { NoAccess, PageTitle } from "@/components/ui/page-parts";
import { Tabs } from "@/components/ui/tabs";
import type { components } from "@/lib/api/schema";
import { api, load } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";
import { day } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { isReport, quickPeriods, REPORTS, type ReportKey } from "../periods";

type Report = components["schemas"]["Report"];
type Table = Report["tables"][number];

export async function generateMetadata({ params }: PageProps<"/reports/[report]">): Promise<Metadata> {
  const { report } = await params;
  return { title: isReport(report) ? `${REPORTS[report]} report` : "Reports" };
}

function cellText(value: string | number | null, type: Table["columns"][number]["type"]) {
  if (value === null) return "–";
  if (typeof value === "number") return formatValue(value, type);
  return /^\d{4}-\d{2}-\d{2}$/.test(value) ? <span className="whitespace-nowrap">{formatDate(value)}</span> : value;
}

type Row = { key: string; cells: Table["rows"][number] };

function ReportTable({ title, columns, rows }: Table) {
  return (
    <section className="space-y-3">
      <h2 className="text-xl font-bold">{title}</h2>
      <DataTable<Row>
        caption={title}
        rows={rows.map((cells, index) => ({ key: String(index), cells }))}
        rowKey={({ key }) => key}
        empty="Nothing to show."
        columns={columns.map(({ label, type }, index) => ({ header: label, ...(type !== "text" && { align: "right" as const }), cell: ({ cells }) => cellText(cells[index] ?? null, type) }))}
      />
    </section>
  );
}

function PeriodForm({ report, from, to, problem }: { report: ReportKey; from?: string; to?: string; problem?: string }) {
  const box = "min-h-11 rounded-xl border border-control bg-surface px-3";
  return (
    <section aria-label="Period" className="space-y-3">
      <ul className="flex flex-wrap gap-2">
        {quickPeriods(report).map((quick) => (
          <li key={quick.label}>
            <Link href={`/reports/${report}?from=${quick.from}&to=${quick.to}`} aria-current={quick.from === from && quick.to === to ? "true" : undefined} className="inline-flex min-h-11 items-center rounded-xl border border-control bg-surface px-4 font-semibold hover:bg-raised aria-[current]:border-accent aria-[current]:text-accent-text">
              {quick.label}
            </Link>
          </li>
        ))}
      </ul>
      <form className="flex flex-wrap items-end gap-3">
        {[["from", "From", from], ["to", "To", to]].map(([name, label, value]) => (
          <label key={name} className="block">
            <span className="mb-1.5 block font-semibold">{label}</span>
            {/* The key makes the box follow a quick link. */}
            <input key={value} type="date" name={name} defaultValue={value} required className={box} />
          </label>
        ))}
        <Button type="submit" variant="secondary">Show</Button>
      </form>
      {problem && <p role="alert" className="font-semibold text-danger">{problem}</p>}
    </section>
  );
}

export default async function ReportPage({ params, searchParams }: PageProps<"/reports/[report]">) {
  const [session, { report: key }, raw] = await Promise.all([requireSession(), params, searchParams]);
  if (!isReport(key)) notFound();
  const asked = { from: day(raw, "from"), to: day(raw, "to") };
  const answer = await api.GET("/v1/admin/reports/{report}", { params: { path: { report: key }, query: asked } });
  // A period the API refuses is explained beside the dates. Everything else is handled as on every page.
  const problem = answer.response.status === 400 ? (answer.error?.error.fields?.[0]?.message ?? "Check the dates and try again.") : undefined;
  const report = problem ? null : await load(Promise.resolve(answer));
  if (!report && !problem) return <NoAccess />;

  // The other reports open with the same dates. Expiry looks ahead, so it does not share them.
  const dates = asked.from && asked.to && !problem ? `?from=${asked.from}&to=${asked.to}` : "";
  const href = (name: string) => `/reports/${name}${name === "near-expiry" || key === "near-expiry" ? "" : dates}`;
  return (
    <div className="space-y-6">
      <PageTitle>Reports</PageTitle>
      <Tabs label="Reports" current={href(key)} items={Object.entries(REPORTS).map(([name, label]) => ({ href: href(name), label }))} />
      <PeriodForm report={key} from={report?.from ?? asked.from} to={report?.to ?? asked.to} problem={problem} />
      {report && (
        <>
          <div className="space-y-2">
            <h2 className="text-2xl font-bold">{report.title}, {formatDate(report.from)} to {formatDate(report.to)}</h2>
            <p className="max-w-3xl text-muted">{report.explanation}</p>
          </div>
          {session.permissions.includes("reports:export") && (
            <form action={`/reports/${key}/export`} className="flex flex-wrap gap-3">
              <input type="hidden" name="from" value={report.from} />
              <input type="hidden" name="to" value={report.to} />
              <Button type="submit" variant="secondary" name="format" value="xlsx">Download Excel</Button>
              <Button type="submit" variant="secondary" name="format" value="csv">Download CSV</Button>
            </form>
          )}
          <dl className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {report.figures.map(({ label, value, unit }) => (
              <div key={label} className="rounded-2xl border border-line bg-surface p-5">
                <dt className="text-muted">{label}</dt>
                <dd className="text-2xl font-extrabold break-words">{formatValue(value, unit)}</dd>
              </div>
            ))}
          </dl>
          {report.chart && <BarChart {...report.chart} />}
          {report.tables.map((table) => <ReportTable key={table.title} {...table} />)}
        </>
      )}
    </div>
  );
}
