import { notFound } from "next/navigation";
import { passFile } from "@/lib/api/pass-file";

export async function GET(request: Request, { params }: RouteContext<"/exports/[list]">) {
  const { list } = await params;
  // The name becomes part of the API's address, so it may not lead anywhere else.
  if (!/^[a-z]+$/.test(list)) notFound();
  return passFile({ data: { path: `/v1/admin/exports/${list}${new URL(request.url).search}` }, response: new Response() });
}
