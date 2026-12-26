"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { useEffect } from "react";

/** The lists that have pages of their own below them. */
const LISTS: Record<string, string> = {
  "/complaints": "Complaints", "/content": "Website content", "/customers": "Customers", "/employees": "Employees", "/leads": "Leads", "/messages": "Messages", "/orders": "Orders", "/organisations": "Business accounts",
  "/pricing": "Pricing", "/products": "Products", "/quotes": "Quotes", "/reports": "Reports", "/returns": "Returns", "/stock": "Stock", "/stock/batches": "Batches", "/stock/recalls": "Recalls",
};
/** These are tabs beside their list, not pages below it. */
const TABS = new Set(["/content/site", "/pricing/offers", "/stock/batches", "/stock/recalls", "/messages/outbox"]);

/** The search and filters each list had when it was last open, until the browser tab is closed or loaded again. */
const lastSeen = new Map<string, string>();

/** At the top of every page for adding, editing or looking at one thing. It leads to the list, with the same filters as before. */
export function BackButton() {
  const path = usePathname();
  const query = useSearchParams().toString();
  useEffect(() => {
    if (path in LISTS) lastSeen.set(path, query);
  }, [path, query]);

  const list = path.slice(0, path.lastIndexOf("/"));
  const name = LISTS[list];
  if (!name || TABS.has(path)) return null;
  // Only read when the link is drawn. The server knows no earlier list, and neither does a page that was just loaded.
  const before = lastSeen.get(list);
  return (
    <Link href={before ? `${list}?${before}` : list} className="mb-5 inline-flex min-h-11 items-center gap-2 rounded-xl border border-control bg-surface px-4 font-semibold hover:bg-raised">
      <ArrowLeft aria-hidden className="size-5" />
      Back to {name}
    </Link>
  );
}
