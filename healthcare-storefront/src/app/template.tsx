import { ViewTransition, type ReactNode } from "react";

/** A short change from one part of the website to the next. Browsers without support simply show the new page. */
export default function Template({ children }: { children: ReactNode }) {
  return <ViewTransition enter="page" exit="page" default="none">{children}</ViewTransition>;
}
