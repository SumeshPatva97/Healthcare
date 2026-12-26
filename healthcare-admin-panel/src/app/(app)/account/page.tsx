import type { Metadata } from "next";
import Link from "next/link";
import { Details, PageTitle, Panel, textLink } from "@/components/ui/page-parts";
import { roles } from "@/lib/labels";
import { requireSession } from "@/lib/session";

export const metadata: Metadata = { title: "Your account" };

export default async function AccountPage() {
  const session = await requireSession();
  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>Your account</PageTitle>
      <Panel title="Details">
        <Details items={[["Name", session.name], ["Email", session.email], ["Role", roles[session.role]], ["Two-factor login", session.hasTwoFactor ? "On" : "Off"]]} />
        {!session.hasTwoFactor && <Link href="/login/setup" className={textLink}>Set up two-factor login</Link>}
      </Panel>
      <Panel title="Password">
        <p>To change your password, we send a link to your email.</p>
        <Link href="/forgot-password" className={textLink}>Change your password</Link>
      </Panel>
    </div>
  );
}
