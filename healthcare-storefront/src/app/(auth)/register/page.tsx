import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormCheckbox, FormField } from "@/components/ui/action-form";
import { register } from "../actions";

export const metadata: Metadata = { title: "Create an account" };

export default function RegisterPage() {
  return (
    <AuthPage
      title="Create an account"
      intro="Buying for a business? Create your own account first, then apply for business prices from it."
      footer={<p>Already registered? <TextLink href="/login">Log in</TextLink></p>}
    >
      <ActionForm action={register} submitLabel="Create account">
        <FormField label="Full name" name="name" required maxLength={120} autoComplete="name" />
        <FormField label="Email" name="email" type="email" required autoComplete="email" />
        <FormField label="Mobile number" name="phone" type="tel" autoComplete="tel" />
        <FormField label="Password" name="password" type="password" required minLength={10} maxLength={128} autoComplete="new-password" hint="At least 10 characters. A few unrelated words work well." />
        <FormCheckbox name="acceptTerms" required label={<>I accept the <TextLink href="/policies/terms" target="_blank">terms</TextLink> and the <TextLink href="/policies/privacy-policy" target="_blank">privacy policy</TextLink>.</>} />
        <FormCheckbox name="marketingEmail" label="Email me about offers and new products. (optional)" />
      </ActionForm>
    </AuthPage>
  );
}
