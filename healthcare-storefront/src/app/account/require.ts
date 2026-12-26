import "server-only";
import { load } from "@/lib/api/server";

/** Account data belongs to whoever is logged in, so there is no "no permission" case to show. */
export async function required<T>(request: Parameters<typeof load<T>>[0]): Promise<T> {
  const data = await load(request);
  if (data === null) throw new Error("The API refused access to the customer's own account");
  return data;
}
