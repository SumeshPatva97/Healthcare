import Link from "next/link";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-40 px-4 pt-3 sm:px-6">
      <div className="glass mx-auto flex max-w-6xl items-center justify-between rounded-2xl px-5 py-2">
        <Link href="/" className="py-2 text-xl font-extrabold tracking-tight">
          Health<span className="text-accent-text">easy</span>
        </Link>
        <ThemeToggle />
      </div>
    </header>
  );
}
