import Link from "next/link";
import { Badge, type Tone } from "@/components/ui/badge";
import { BarChart, formatValue } from "@/components/ui/bar-chart";
import { DataTable } from "@/components/ui/data-table";
import { api } from "@/lib/api/server";
import { getSystemStatus, type ServiceState } from "@/lib/api/system-status";
import { compared } from "@/lib/figures";
import { requireSession } from "@/lib/session";
import { waitingFor } from "@/lib/waiting";

const states: Record<ServiceState, { label: string; tone: Tone }> = {
  up: { label: "Working", tone: "success" },
  down: { label: "Not reachable", tone: "danger" },
  unknown: { label: "Unknown", tone: "warning" },
};

export default async function OverviewPage() {
  const session = await requireSession();
  const [status, waiting, dashboard] = await Promise.all([
    getSystemStatus(process.env.API_URL ?? "http://localhost:4000"),
    waitingFor(session),
    // The page must still show the system status when the API is down.
    session.permissions.includes("dashboard:read") ? api.GET("/v1/admin/dashboard").then(({ data }) => data ?? null, () => null) : null,
  ]);
  const rows = [
    { name: "API", state: status.api },
    { name: "Database", state: status.database },
    { name: "Redis", state: status.redis },
  ];
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-3xl font-extrabold">Overview</h1>
      {waiting.length > 0 && (
        <section aria-label="Waiting for staff">
          <ul className="grid gap-3 sm:grid-cols-2">
            {waiting.map(({ label, href, total }) => (
              <li key={href}>
                <Link href={href} className="flex items-center justify-between gap-4 rounded-2xl border border-line bg-surface p-5 font-semibold hover:bg-raised">
                  {label}
                  <span className={`text-2xl font-extrabold tabular-nums ${total ? "text-accent-text" : "text-muted"}`}>{total}</span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
      {dashboard && dashboard.figures.length > 0 && (
        <section aria-label="Figures" className="space-y-4">
          <dl className="grid gap-3 sm:grid-cols-2">
            {dashboard.figures.map((figure) => {
              const show = (value: number) => formatValue(value, figure.unit);
              return (
                <div key={figure.label} className="rounded-2xl border border-line bg-surface p-5">
                  <dt className="font-semibold">{figure.label}, last {dashboard.days} days</dt>
                  <dd>
                    <span className="block text-2xl font-extrabold tabular-nums">{show(figure.recent)}</span>
                    <span className="block text-sm text-muted">{compared(figure)}</span>
                    <span className="mt-2 block">Today: <strong className="tabular-nums">{show(figure.today)}</strong></span>
                  </dd>
                </div>
              );
            })}
          </dl>
          {dashboard.sales && <BarChart title={dashboard.sales.title} unit="money" points={dashboard.sales.points} />}
        </section>
      )}
      <DataTable
        caption="System status"
        rows={rows}
        rowKey={(row) => row.name}
        empty="No services to show."
        columns={[
          { header: "Service", cell: (row) => row.name },
          { header: "Status", cell: (row) => <Badge tone={states[row.state].tone}>{states[row.state].label}</Badge> },
        ]}
      />
    </div>
  );
}
