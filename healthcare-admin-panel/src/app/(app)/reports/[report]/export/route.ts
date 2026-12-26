import { passFile } from "@/lib/api/pass-file";
import { isReport } from "../../periods";

export async function GET(request: Request, { params }: RouteContext<"/reports/[report]/export">) {
  const { report } = await params;
  if (!isReport(report)) return new Response("There is no such report.", { status: 404 });
  return passFile({ data: { path: `/v1/admin/reports/${report}/export${new URL(request.url).search}` }, response: new Response() });
}
