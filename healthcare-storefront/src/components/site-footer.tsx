import Link from "next/link";
import type { SiteLayout } from "@/lib/content";
import { QualityChoiceField } from "./motion/quality-choice";

type Menu = SiteLayout["footer"];
/** Shown until a menu has been written in the admin panel. */
const FIRST_MENU: Menu = [{ label: "All products", href: "/products", children: [] }, { label: "Brands", href: "/brands", children: [] }, { label: "Articles", href: "/articles", children: [] }];
const row = "inline-flex min-h-11 items-center hover:text-ink hover:underline";

export function SiteFooter({ menu }: { menu: Menu }) {
  const items = menu.length ? menu : FIRST_MENU;
  return (
    <footer className="print:hidden mt-16 border-t border-line text-muted">
      <div className="wrap space-y-10 pt-12 pb-8">
        <div className="flex flex-wrap justify-between gap-x-16 gap-y-8">
          <nav aria-label="Footer">
            <ul className="flex flex-wrap gap-x-10 gap-y-2">
              {items.map((item, index) => (
                <li key={index}>
                  <Link href={item.href} className="inline-flex min-h-11 items-center font-semibold text-ink hover:underline">{item.label}</Link>
                  {item.children.length > 0 && <ul>{item.children.map((child, at) => <li key={at}><Link href={child.href} className={row}>{child.label}</Link></li>)}</ul>}
                </li>
              ))}
            </ul>
          </nav>
          {/* These two stay here whatever the menu holds: people without an account have no other way to them. */}
          <ul className="flex flex-wrap gap-x-8">
            <li><Link href="/orders" className={row}>Find your order</Link></li>
            <li><Link href="/complaints" className={row}>Complaints and help</Link></li>
          </ul>
        </div>
        <div className="flex flex-wrap items-end justify-between gap-6 border-t border-line pt-8">
          <p className="headline text-6xl text-ink sm:text-8xl">Healtheasy</p>
          <QualityChoiceField />
        </div>
      </div>
    </footer>
  );
}
