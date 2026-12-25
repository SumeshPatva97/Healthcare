import { api } from "@/lib/api/server";
import { passFile } from "@/lib/api/pass-file";

export async function GET(_request: Request, { params }: RouteContext<"/products/[id]/documents/[documentId]">) {
  return passFile(await api.POST("/v1/admin/products/{id}/documents/{documentId}/link", { params: { path: await params } }));
}
