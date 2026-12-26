import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { forgotPassword } from "../actions";

export const metadata: Metadata = { title: "Forgot your password?" };

export default function ForgotPasswordPage() {
  return (
    <AuthPage title="Forgot your password?" intro="Enter your email and we will send you a link to choose a new one." footer={<TextLink href="/login">Back to log in</TextLink>}>
      <ActionForm action={forgotPassword} submitLabel="Send the link">
        <FormField label="Email" name="email" type="email" required autoComplete="username" />
      </ActionForm>
    </AuthPage>
  );
}
