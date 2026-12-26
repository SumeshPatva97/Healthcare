import { passFile } from "@/lib/api/pass-file";

export async function GET(_request: Request, { params }: RouteContext<"/privacy-requests/[id]/copy">) {
  const { id } = await params;
  return passFile({ data: { path: `/v1/admin/privacy-requests/${encodeURIComponent(id)}/copy?format=xlsx` }, response: new Response() });
}
