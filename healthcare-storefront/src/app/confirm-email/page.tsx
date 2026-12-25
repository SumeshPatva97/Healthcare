import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { confirmEmail } from "./actions";

export const metadata: Metadata = { title: "Confirm your new email", robots: { index: false } };

// Opening the link changes nothing by itself, because mail scanners open links too.
export default async function ConfirmEmailPage({ searchParams }: PageProps<"/confirm-email">) {
  const { token } = await searchParams;
  if (typeof token !== "string") {
    return <AuthPage title="This link is not complete" intro="Open the link from the email again, or copy all of it." footer={<TextLink href="/account">Ask for a new link</TextLink>} />;
  }
  return (
    <AuthPage
      title="Confirm your new email"
      intro="Enter your Healtheasy password to start using this email. Every other device will be logged out."
      footer={<p>Did not ask for this? Close this page. Nothing will change.</p>}
    >
      <ActionForm action={confirmEmail} submitLabel="Confirm new email">
        <input type="hidden" name="token" value={token} />
        <FormField label="Password" name="password" type="password" required autoComplete="current-password" />
      </ActionForm>
    </AuthPage>
  );
}
