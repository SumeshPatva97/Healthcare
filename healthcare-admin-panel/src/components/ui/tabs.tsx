import Link from "next/link";

/** Links between the pages of one module. */
export function Tabs({ label, current, items }: { label: string; current: string; items: { href: string; label: string }[] }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-2 border-b border-line pb-3">
      {items.map(({ href, label: text }) => (
        <Link key={href} href={href} aria-current={href === current ? "page" : undefined} className={`inline-flex min-h-11 items-center rounded-xl px-4 font-semibold ${href === current ? "bg-accent text-on-accent" : "hover:bg-raised"}`}>
          {text}
        </Link>
      ))}
    </nav>
  );
}
