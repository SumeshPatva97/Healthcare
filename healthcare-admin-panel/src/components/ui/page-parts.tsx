import Link from "next/link";
import type { ReactNode } from "react";

export function PageTitle({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h1 className="min-w-0 text-3xl font-extrabold text-balance">{children}</h1>
      {action}
    </div>
  );
}

export function Panel({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-4 rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <h2 className="text-xl font-bold">{title}</h2>
      {children}
    </section>
  );
}

export function Details({ items }: { items: [label: string, value: ReactNode][] }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">
      {items.map(([label, value]) => (
        <div key={label}>
          <dt className="text-sm text-muted">{label}</dt>
          <dd className="font-semibold break-words">{value ?? "Not given"}</dd>
        </div>
      ))}
    </dl>
  );
}

export function NoAccess() {
  return <p className="rounded-2xl border border-line bg-surface p-10 text-center">You do not have permission to see this page. Ask a Superadmin if you need it.</p>;
}

/** Opens to show a form. The second step keeps people from acting by accident, also without JavaScript. */
export function Reveal({ title, children }: { title: string; children: ReactNode }) {
  return (
    <details className="rounded-xl border border-line px-4 py-2 open:pb-4">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">{title}</summary>
      <div className="space-y-4 pt-2">{children}</div>
    </details>
  );
}

export const linkButton = "inline-flex min-h-11 items-center justify-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover";
export const textLink = "font-semibold text-accent-text underline";

type Option = { value: string; label: string };
type Filter = { name: string; label: string; value?: string; options: Option[] };
type SearchProps = { q?: string; status?: string; statuses: Option[]; searchLabel?: string; more?: Filter[] };

/** A plain GET form, so a filtered list has its own address and works with the back button. */
export function ListFilters({ q, status, statuses, searchLabel, more = [] }: SearchProps) {
  const box = "min-h-11 w-full rounded-xl border border-control bg-surface px-3";
  return (
    <form className="flex flex-wrap items-end gap-3">
      {searchLabel && (
        <label className="block w-full flex-1 basis-60">
          <span className="mb-1.5 block font-semibold">{searchLabel}</span>
          <input type="search" name="q" defaultValue={q} maxLength={100} className={box} />
        </label>
      )}
      {[{ name: "status", label: "Status", value: status, options: statuses }, ...more].map((filter) => (
        <label key={filter.name} className="block">
          <span className="mb-1.5 block font-semibold">{filter.label}</span>
          {/* The key makes the box follow a link to another filter, which keeps the page. */}
          <select key={filter.value} name={filter.name} defaultValue={filter.value ?? ""} className={box}>
            <option value="">All</option>
            {filter.options.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>
      ))}
      <button type="submit" className="min-h-11 rounded-xl border border-control bg-surface px-5 font-semibold hover:bg-raised">Show</button>
    </form>
  );
}

/** Search without a status filter. */
export function SearchBox({ q, label }: { q?: string; label: string }) {
  return (
    <form className="flex flex-wrap items-end gap-3">
      <label className="block w-full flex-1 basis-60">
        <span className="mb-1.5 block font-semibold">{label}</span>
        <input type="search" name="q" defaultValue={q} maxLength={100} className="min-h-11 w-full rounded-xl border border-control bg-surface px-3" />
      </label>
      <button type="submit" className="min-h-11 rounded-xl border border-control bg-surface px-5 font-semibold hover:bg-raised">Search</button>
    </form>
  );
}

type PagerProps = { meta: { page: number; pageSize: number; total: number }; query: Record<string, string | undefined> };

export function Pager({ meta: { page, pageSize, total }, query }: PagerProps) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages === 1 && page === 1) return null;
  const href = (target: number) => {
    const params = new URLSearchParams(Object.entries(query).flatMap(([key, value]) => (value ? [[key, value]] : [])));
    params.set("page", String(target));
    return `?${params}`;
  };
  return (
    <nav aria-label="Pages" className="flex items-center gap-4">
      {page > 1 && <Link href={href(Math.min(page - 1, pages))} className={textLink}>Previous</Link>}
      <span className="text-muted">Page {page} of {pages}</span>
      {page < pages && <Link href={href(page + 1)} className={textLink}>Next</Link>}
    </nav>
  );
}
