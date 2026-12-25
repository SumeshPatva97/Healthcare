import { connection } from "next/server";
import { Badge, type Tone } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { getSystemStatus, type ServiceState } from "@/lib/api/system-status";

const states: Record<ServiceState, { label: string; tone: Tone }> = {
  up: { label: "Working", tone: "success" },
  down: { label: "Not reachable", tone: "danger" },
  unknown: { label: "Unknown", tone: "warning" },
};

export default async function OverviewPage() {
  await connection();
  const status = await getSystemStatus(process.env.API_URL ?? "http://localhost:4000");
  const rows = [
    { name: "API", state: status.api },
    { name: "Database", state: status.database },
    { name: "Redis", state: status.redis },
  ];
  return (
    <div className="max-w-3xl space-y-6">
      <h1 className="text-3xl font-extrabold">Overview</h1>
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
