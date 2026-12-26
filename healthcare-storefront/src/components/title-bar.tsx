import type { ReactNode } from "react";

/** The title of a list of products. */
export function TitleBar({ as: Heading = "h2", id, children }: { as?: "h1" | "h2"; id?: string; children: ReactNode }) {
  return <Heading id={id} className={`headline break-words text-balance ${Heading === "h1" ? "text-4xl sm:text-6xl" : "text-3xl sm:text-4xl"}`}>{children}</Heading>;
}
