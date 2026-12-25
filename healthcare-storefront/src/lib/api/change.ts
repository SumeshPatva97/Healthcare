import "server-only";
import { refresh } from "next/cache";
import { submit } from "./form";

/** Saves a change and shows the page again with the new data. */
export async function change(...parameters: Parameters<typeof submit>) {
  const state = await submit(...parameters);
  if (state.ok) refresh();
  return state;
}
