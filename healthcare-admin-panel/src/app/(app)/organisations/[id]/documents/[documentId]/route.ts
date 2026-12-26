import { passFile } from "@/lib/api/pass-file";
import { api } from "@/lib/api/server";

export async function GET(_request: Request, { params }: RouteContext<"/organisations/[id]/documents/[documentId]">) {
  return passFile(await api.POST("/v1/admin/organisations/{id}/documents/{documentId}/link", { params: { path: await params } }));
}
