import { passFile } from "@/lib/api/pass-file";

export const GET = (request: Request) => passFile({ data: { path: `/v1/admin/audit-logs/export${new URL(request.url).search}` }, response: new Response() });
