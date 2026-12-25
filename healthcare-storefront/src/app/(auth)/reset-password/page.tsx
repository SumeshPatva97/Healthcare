import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { resetPassword } from "../actions";

export const metadata: Metadata = { title: "Choose a new password" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  const { token } = await searchParams;
  const again = <TextLink href="/forgot-password">Ask for a new link</TextLink>;
  if (typeof token !== "string") {
    return <AuthPage title="This link is not complete" intro="Open the link from the email again, or copy all of it." footer={again} />;
  }
  return (
    <AuthPage title="Choose a new password" intro="Every device that is logged in will be logged out." footer={again}>
      <ActionForm action={resetPassword} submitLabel="Save password">
        <input type="hidden" name="token" value={token} />
        <FormField label="New password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint="At least 10 characters. A few unrelated words work well." />
      </ActionForm>
    </AuthPage>
  );
}
