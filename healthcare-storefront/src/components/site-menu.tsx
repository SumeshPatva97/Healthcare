import Link from "next/link";
import type { SiteLayout } from "@/lib/content";

const row = "inline-flex min-h-11 items-center rounded-full px-3 font-semibold hover:bg-raised";

/** The menu written in the admin panel. It wraps onto more lines on small screens. */
export function SiteMenu({ menu }: { menu: SiteLayout["header"] }) {
  if (!menu.length) return null;
  return (
    <nav aria-label="Main" className="border-t border-line">
      <ul className="flex flex-wrap gap-1 pt-1">
        {menu.map((item, index) => (
          <li key={index} className="flex flex-wrap">
            <Link href={item.href} className={row}>{item.label}</Link>
            {item.children.map((child, at) => <Link key={at} href={child.href} className={`${row} font-normal text-muted`}>{child.label}</Link>)}
          </li>
        ))}
      </ul>
    </nav>
  );
}
