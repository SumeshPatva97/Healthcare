import { Boxes, Building2, ChartColumn, Contact, FileSignature, FileText, Image, IndianRupee, Landmark, LayoutDashboard, LifeBuoy, LogOut, Mail, Package, Percent, ReceiptText, ScrollText, Settings, ShieldCheck, ShoppingCart, Star, Tags, Undo2, UserLock, UserPlus, Users, Wallet } from "lucide-react";
import Link from "next/link";
import { logOut } from "@/app/(auth)/actions";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { roles, type RoleKey } from "@/lib/labels";

/** Modules are added here as they are built. A link is hidden when the API would refuse it. */
const items = [
  { href: "/", label: "Overview", icon: LayoutDashboard, permission: null },
  { href: "/orders", label: "Orders", icon: ShoppingCart, permission: "orders:read" },
  { href: "/quotes", label: "Quotes", icon: FileSignature, permission: "quotes:read" },
  { href: "/bank-transfers", label: "Bank transfers", icon: Landmark, permission: "bank_transfers:read" },
  { href: "/returns", label: "Returns", icon: Undo2, permission: "returns:read" },
  { href: "/refunds", label: "Refunds", icon: Wallet, permission: "refunds:read" },
  { href: "/invoices", label: "Invoices", icon: ReceiptText, permission: "invoices:read" },
  { href: "/complaints", label: "Complaints", icon: LifeBuoy, permission: "complaints:read" },
  { href: "/leads", label: "Leads", icon: UserPlus, permission: "leads:read" },
  { href: "/customers", label: "Customers", icon: Contact, permission: "customers:read" },
  { href: "/reports", label: "Reports", icon: ChartColumn, permission: "reports:read" },
  { href: "/products", label: "Products", icon: Package, permission: "products:read" },
  { href: "/catalogue", label: "Catalogue setup", icon: Tags, permission: "products:read" },
  { href: "/stock", label: "Stock", icon: Boxes, permission: "stock:read" },
  { href: "/pricing", label: "Pricing", icon: IndianRupee, permission: "pricing:read" },
  { href: "/tax-rates", label: "Tax rates", icon: Percent, permission: "tax:read" },
  { href: "/content", label: "Website content", icon: FileText, permission: "cms:read" },
  { href: "/media", label: "Media library", icon: Image, permission: "cms:read" },
  { href: "/reviews", label: "Reviews", icon: Star, permission: "reviews:read" },
  { href: "/organisations", label: "Business accounts", icon: Building2, permission: "organisations:read" },
  { href: "/employees", label: "Employees", icon: Users, permission: "employees:read" },
  { href: "/roles", label: "Permissions", icon: ShieldCheck, permission: "roles:read" },
  { href: "/privacy-requests", label: "Data requests", icon: UserLock, permission: "customers:delete" },
  { href: "/audit-log", label: "Audit log", icon: ScrollText, permission: "audit:read" },
  { href: "/messages", label: "Messages", icon: Mail, permission: "notifications:read" },
  { href: "/settings", label: "Settings", icon: Settings, permission: "settings:read" },
];

type SidebarProps = { name: string; role: RoleKey; permissions: string[] };
// The menu scrolls, which would cut off an outline around the link.
const row = "flex min-h-11 w-full items-center gap-3 rounded-xl px-3 font-semibold hover:bg-raised focus-visible:-outline-offset-3!";

export function Sidebar({ name, role, permissions }: SidebarProps) {
  const visible = items.filter(({ permission }) => !permission || permissions.includes(permission));
  return (
    <aside className="p-3 lg:sticky lg:top-0 lg:h-dvh">
      <div className="glass flex h-full flex-wrap items-center gap-4 rounded-2xl p-3 lg:flex-col lg:flex-nowrap lg:items-stretch">
        <div className="flex flex-1 items-center justify-between lg:flex-none">
          <p className="px-2 text-lg font-extrabold tracking-tight">Healtheasy</p>
          <ThemeToggle />
        </div>
        <nav aria-label="Main" className="w-full overflow-x-auto lg:min-h-0 lg:flex-1 lg:overflow-y-auto">
          <ul className="flex gap-1 lg:block lg:space-y-1">
            {visible.map(({ href, label, icon: Icon }) => (
              <li key={href}>
                <Link href={href} className={`${row} whitespace-nowrap`}>
                  <Icon aria-hidden className="size-5 shrink-0" />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="flex w-full items-center justify-between gap-2 lg:block lg:border-t lg:border-line lg:pt-3">
          <Link href="/account" className="block min-w-0 rounded-xl px-3 py-1.5 hover:bg-raised">
            <span className="block truncate font-semibold">{name}</span>
            <span className="block text-sm text-muted">{roles[role]}</span>
          </Link>
          <form action={logOut}>
            <button type="submit" className={row}>
              <LogOut aria-hidden className="size-5" />
              Log out
            </button>
          </form>
        </div>
      </div>
    </aside>
  );
}
