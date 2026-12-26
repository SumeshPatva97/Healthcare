import type { ReactNode } from "react";
import { BackButton } from "@/components/back-button";
import { Sidebar } from "@/components/sidebar";
import { requireSession } from "@/lib/session";

export default async function AppLayout({ children }: { children: ReactNode }) {
  const session = await requireSession();
  return (
    <div className="lg:grid lg:grid-cols-[16rem_1fr]">
      <Sidebar name={session.name} role={session.role} permissions={session.permissions} />
      <main id="main" className="min-w-0 px-4 py-8 wrap-break-word sm:px-8">
        <BackButton />
        {children}
      </main>
      {/* For the message of a form that is no longer on the page. ActionForm writes here. */}
      <p id="announcements" role="status" className="sr-only" />
    </div>
  );
}
