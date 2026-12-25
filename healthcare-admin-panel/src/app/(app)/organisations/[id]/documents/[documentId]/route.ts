import { api, API_URL, apiHeaders } from "@/lib/api/server";

/** Asks the API for a one-minute link and passes the file on, so the link itself never reaches the browser. */
export async function GET(_request: Request, { params }: RouteContext<"/organisations/[id]/documents/[documentId]">) {
  const path = await params;
  const { data, response } = await api.POST("/v1/admin/organisations/{id}/documents/{documentId}/link", { params: { path } });
  const file = data && (await fetch(new URL(data.path, API_URL), { headers: await apiHeaders(), cache: "no-store" }));
  if (!file?.ok) return new Response("This document could not be opened. Go back and try again.", { status: file?.status ?? response.status });
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  for (const name of ["Content-Type", "Content-Disposition"]) headers.set(name, file.headers.get(name) ?? "");
  return new Response(file.body, { headers });
}
