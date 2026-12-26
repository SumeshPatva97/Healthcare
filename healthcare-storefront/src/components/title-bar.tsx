import type { ReactNode } from "react";

/** The title of a list of products, in a bar as wide as the list. */
export function TitleBar({ as: Heading = "h2", id, children }: { as?: "h1" | "h2"; id?: string; children: ReactNode }) {
  return <Heading id={id} className="rounded-xl border border-line bg-linear-to-b from-surface to-raised px-4 py-3 text-xl font-bold break-words sm:px-5 sm:text-2xl">{children}</Heading>;
}
