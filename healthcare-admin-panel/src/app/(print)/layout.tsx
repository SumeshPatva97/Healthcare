import type { ReactNode } from "react";
import { PrintButton } from "@/components/ui/print-button";
import { requireSession } from "@/lib/session";

/** Documents for paper: black on white in both themes, without the menu. */
export default async function PrintLayout({ children }: { children: ReactNode }) {
  await requireSession();
  return (
    <main id="main" className="min-h-dvh bg-white p-4 text-black [--focus:#0369a1] sm:p-8 print:p-0">
      <div className="mx-auto max-w-4xl space-y-6">
        <div className="print:hidden"><PrintButton /></div>
        {children}
      </div>
    </main>
  );
}
