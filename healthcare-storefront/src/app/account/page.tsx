import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { Panel } from "@/components/panel";
import { Badge } from "@/components/ui/badge";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { api } from "@/lib/api/server";
import { changeEmail, changePassword, saveProfile, sendPhoneCode, verifyPhone } from "./actions";
import { required } from "./require";
import { COME_BACK } from "./wishlist/come-back";

export const metadata: Metadata = { title: "Your profile" };

export default async function ProfilePage() {
  const account = await required(api.GET("/v1/store/account"));
  // Login ends here. Someone who came to save a product goes back to it.
  if ((await cookies()).has(COME_BACK)) redirect("/account/wishlist/continue");
  return (
    <>
      <h1 className="text-3xl font-extrabold">Your profile</h1>
      {account.business && <p className="text-muted">You buy for <strong className="text-ink">{account.business.legalName}</strong> at business prices.</p>}
      <Panel title="Details">
        <ActionForm action={saveProfile} submitLabel="Save">
          <FormField label="Full name" name="name" required maxLength={120} autoComplete="name" defaultValue={account.name} />
          <FormField label="Mobile number" name="phone" type="tel" autoComplete="tel" defaultValue={account.phone ?? ""} />
        </ActionForm>
      </Panel>
      {account.phone && (
        <Panel title="Mobile verification">
          {account.phoneVerified ? (
            <p>{account.phone} <Badge tone="success">Verified</Badge></p>
          ) : (
            <div className="space-y-6">
              <p className="text-muted">Get a code by SMS to confirm {account.phone} is yours.</p>
              <ActionForm action={sendPhoneCode} submitLabel="Send code" variant="secondary" className="space-y-2" />
              <ActionForm action={verifyPhone} submitLabel="Verify">
                <FormField label="6-digit code" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
              </ActionForm>
            </div>
          )}
        </Panel>
      )}
      <Panel title="Email" intro={<>You log in with <strong className="break-all text-ink">{account.email}</strong>.</>}>
        <ActionForm action={changeEmail} submitLabel="Change email">
          <FormField label="New email" name="newEmail" type="email" required maxLength={254} autoComplete="email" hint="We will send a link to this address. Your email changes after you confirm it." />
          <FormField label="Current password" name="currentPassword" type="password" required autoComplete="current-password" />
          {account.hasTwoFactor && <FormField label="Two-factor code" name="code" required autoComplete="one-time-code" hint="Open your authenticator app and enter the current code." />}
        </ActionForm>
      </Panel>
      <Panel title="Password">
        <ActionForm action={changePassword} submitLabel="Change password">
          <FormField label="Current password" name="currentPassword" type="password" required autoComplete="current-password" />
          <FormField label="New password" name="newPassword" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint="At least 10 characters." />
        </ActionForm>
      </Panel>
    </>
  );
}
