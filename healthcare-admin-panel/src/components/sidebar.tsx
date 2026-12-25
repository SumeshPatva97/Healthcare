import { LayoutDashboard } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ui/theme-toggle";

/** Modules are added here as they are built, so the menu never leads nowhere. */
const items = [{ href: "/", label: "Overview", icon: LayoutDashboard }];

export function Sidebar() {
  return (
    <aside className="p-3 lg:sticky lg:top-0 lg:h-dvh">
      <div className="glass flex h-full items-center gap-4 rounded-2xl p-3 lg:flex-col lg:items-stretch">
        <p className="px-2 text-lg font-extrabold tracking-tight">Healtheasy</p>
        <nav aria-label="Main" className="flex-1">
          <ul>
            {items.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className="flex min-h-11 items-center gap-3 rounded-xl px-3 font-semibold hover:bg-raised">
                  <Icon aria-hidden className="size-5" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <ThemeToggle />
      </div>
    </aside>
  );
}
