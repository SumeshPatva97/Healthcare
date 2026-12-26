import "server-only";
import { API_URL, apiHeaders } from "./server";

/** Fetches a private file from its one-minute link and passes it on, so the link itself never reaches the browser. */
export async function passFile({ data, response }: { data?: { path: string }; response: Response }): Promise<Response> {
  const file = data && (await fetch(new URL(data.path, API_URL), { headers: await apiHeaders(), cache: "no-store" }));
  if (!file?.ok) {
    const problem = (await file?.json().catch(() => null)) as { error?: { message?: string; fields?: { message: string }[] } } | null | undefined;
    return new Response(problem?.error?.fields?.[0]?.message ?? problem?.error?.message ?? "This file could not be opened. Go back and try again.", { status: file?.status ?? response.status });
  }
  const headers = new Headers({ "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
  for (const name of ["Content-Type", "Content-Disposition"]) headers.set(name, file.headers.get(name) ?? "");
  return new Response(file.body, { headers });
}
