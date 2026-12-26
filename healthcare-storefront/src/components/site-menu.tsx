"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { SiteLayout } from "@/lib/content";

type Menu = SiteLayout["header"];
const row = "inline-flex min-h-11 items-center rounded-full px-3 font-semibold hover:bg-raised";
/** Shown until a menu has been written in the admin panel. */
const FIRST_MENU: Menu = [["All products", "/products"], ["Brands", "/brands"], ["Articles", "/articles"]].map(([label, href]) => ({ label: label!, href: href!, children: [] }));

/** The second level is not muted: on glass, muted text is too faint while a white picture passes below it. */
function Items({ menu, className }: { menu: Menu; className: string }) {
  return (
    <ul className={className}>
      {menu.map((item, index) => (
        <li key={index} className="flex flex-wrap">
          <Link href={item.href} className={row}>{item.label}</Link>
          {item.children.map((child, at) => <Link key={at} href={child.href} className={`${row} font-normal`}>{child.label}</Link>)}
        </li>
      ))}
    </ul>
  );
}

/** The menu written in the admin panel. On phones it is folded away, so a long menu does not push the page down. */
export function SiteMenu({ menu }: { menu: Menu }) {
  const path = usePathname();
  const items = menu.length ? menu : FIRST_MENU;
  return (
    <nav aria-label="Main" className="mt-2 border-t border-line pt-1">
      {/* A new key closes the menu after moving to another page. */}
      <details key={path} className="md:hidden">
        <summary className="flex min-h-11 cursor-pointer items-center px-3 font-semibold">Menu</summary>
        <Items menu={items} className="flex flex-col gap-1 pb-2" />
      </details>
      <Items menu={items} className="hidden flex-wrap gap-1 md:flex" />
    </nav>
  );
}
