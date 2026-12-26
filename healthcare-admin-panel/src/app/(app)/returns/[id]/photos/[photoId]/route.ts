import { passFile } from "@/lib/api/pass-file";
import { api } from "@/lib/api/server";

export async function GET(_request: Request, { params }: RouteContext<"/returns/[id]/photos/[photoId]">) {
  return passFile(await api.POST("/v1/admin/returns/{id}/photos/{photoId}/link", { params: { path: await params } }));
}
