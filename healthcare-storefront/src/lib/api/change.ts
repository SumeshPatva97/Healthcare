import "server-only";
import { refresh } from "next/cache";
import { redirect } from "next/navigation";
import { submit } from "./form";

/** Saves a change and shows the page again with the new data. */
export async function change(...parameters: Parameters<typeof submit>) {
  const state = await submit(...parameters);
  if (state.ok) refresh();
  return state;
}

/** Goes to another page after a change to the cart. The header is loaded again too, for its number of units. */
export function leaveFor(path: string): never {
  refresh();
  redirect(path);
}
