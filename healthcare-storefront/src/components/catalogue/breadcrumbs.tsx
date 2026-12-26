import Link from "next/link";
import { breadcrumbData, type Crumb } from "@/lib/catalogue-seo";
import { JsonLd } from "./json-ld";

/** The way back up. The last item is the page itself. */
export function Breadcrumbs({ crumbs }: { crumbs: Crumb[] }) {
  return (
    <>
      <nav aria-label="Breadcrumb">
        <ol className="flex flex-wrap items-center gap-x-3 text-muted">
          {crumbs.map(({ name, path }, index) => (
            <li key={path} className="flex min-h-11 items-center gap-3">
              {index > 0 && <span aria-hidden>/</span>}
              {index < crumbs.length - 1 ? <Link href={path} className="inline-flex min-h-11 items-center text-accent-text hover:underline">{name}</Link> : <span aria-current="page" className="break-words text-ink">{name}</span>}
            </li>
          ))}
        </ol>
      </nav>
      <JsonLd data={breadcrumbData(crumbs)} />
    </>
  );
}
