import type { ReactNode } from "react";
import { ThemeToggle } from "@/components/ui/theme-toggle";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main id="main" className="mx-auto flex min-h-dvh max-w-md flex-col justify-center px-4 py-10">
      <div className="mb-6 flex items-center justify-between">
        <p className="text-xl font-extrabold tracking-tight">
          Health<span className="text-accent-text">easy</span> <span className="text-muted">Admin</span>
        </p>
        <ThemeToggle />
      </div>
      <div className="space-y-6 rounded-2xl border border-line bg-surface p-6 sm:p-8">{children}</div>
    </main>
  );
}
