import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { verifyEmail } from "../actions";

export const metadata: Metadata = { title: "Confirm your email" };

// Opening the link changes nothing by itself, because mail scanners open links too.
export default async function VerifyEmailPage({ searchParams }: PageProps<"/verify-email">) {
  const { token } = await searchParams;
  if (typeof token !== "string") {
    return <AuthPage title="This link is not complete" intro="Open the link from the email again, or copy all of it." footer={<TextLink href="/login">Log in to get a new link</TextLink>} />;
  }
  return (
    <AuthPage
      title="Confirm your email"
      intro="Enter the password you chose to finish creating your account."
      footer={<p>Forgot it? <TextLink href="/forgot-password">Choose a new password</TextLink>. That confirms your email too.</p>}
    >
      <ActionForm action={verifyEmail} submitLabel="Confirm and log in">
        <input type="hidden" name="token" value={token} />
        <FormField label="Password" name="password" type="password" required autoComplete="current-password" />
      </ActionForm>
    </AuthPage>
  );
}
