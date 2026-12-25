import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AccountNav } from "@/components/account-nav";
import { Button } from "@/components/ui/button";
import { logout } from "../(auth)/actions";

export const metadata: Metadata = { robots: { index: false } };

export default function AccountLayout({ children }: { children: ReactNode }) {
  return (
    <div className="grid gap-8 lg:grid-cols-[12rem_1fr]">
      <div className="space-y-4">
        <AccountNav />
        <form action={logout}>
          <Button type="submit" variant="secondary">Log out</Button>
        </form>
      </div>
      <div className="min-w-0 max-w-2xl space-y-6">{children}</div>
    </div>
  );
}
