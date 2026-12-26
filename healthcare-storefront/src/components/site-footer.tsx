import Link from "next/link";
import type { SiteLayout } from "@/lib/content";

export function SiteFooter({ menu }: { menu: SiteLayout["footer"] }) {
  return (
    <footer className="print:hidden border-t border-line px-4 py-8 text-muted sm:px-6">
      <div className="mx-auto max-w-6xl space-y-6">
        {menu.length > 0 && (
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-10 gap-y-4">
              {menu.map((item, index) => (
                <li key={index}>
                  <Link href={item.href} className="inline-flex min-h-11 items-center font-semibold text-ink hover:underline">{item.label}</Link>
                  {item.children.length > 0 && <ul>{item.children.map((child, at) => <li key={at}><Link href={child.href} className="inline-flex min-h-11 items-center hover:underline">{child.label}</Link></li>)}</ul>}
                </li>
              ))}
            </ul>
          </nav>
        )}
        {/* These two stay here whatever the menu holds: people without an account have no other way to them. */}
        <ul className="flex flex-wrap gap-x-6">
          <li><Link href="/orders" className="inline-flex min-h-11 items-center hover:underline">Find your order</Link></li>
          <li><Link href="/complaints" className="inline-flex min-h-11 items-center hover:underline">Complaints and help</Link></li>
        </ul>
        <p>Healtheasy</p>
      </div>
    </footer>
  );
}
