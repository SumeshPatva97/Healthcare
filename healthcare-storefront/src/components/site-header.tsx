import { UserRound } from "lucide-react";
import Link from "next/link";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import type { SiteLayout } from "@/lib/content";
import { CartLink } from "./cart/cart-link";
import { SearchBox } from "./catalogue/search-box";
import { SiteMenu } from "./site-menu";

/** It stays in view on larger screens. On phones it scrolls away, because it would cover too much of the page. */
export function SiteHeader({ menu }: { menu: SiteLayout["header"] }) {
  return (
    <header className="z-40 print:hidden px-4 pt-3 sm:px-6 md:sticky md:top-0">
      <div className="glass mx-auto max-w-6xl rounded-2xl px-5 py-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <Link href="/" className="py-2 text-xl font-extrabold tracking-tight">
            Health<span className="text-accent-text">easy</span>
          </Link>
          <SearchBox className="order-last w-full md:order-none md:w-auto md:max-w-md md:flex-1" />
          <div className="flex items-center gap-1">
            <Link href="/account" className="inline-flex min-h-11 items-center gap-2 rounded-full px-3 font-semibold hover:bg-raised">
              <UserRound aria-hidden className="size-5" />
              <span className="sr-only sm:not-sr-only">Account</span>
            </Link>
            <CartLink />
            <ThemeToggle />
          </div>
        </div>
        <SiteMenu menu={menu} />
      </div>
    </header>
  );
}
