import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { api } from "@/lib/api/server";
import { login } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  // If the API is down the form still opens, and says so when it is sent.
  const session = await api.GET("/v1/store/auth/session").catch(() => null);
  if (session?.data) redirect(session.data.stage === "two_factor" ? "/two-factor" : "/account");
  const { changed } = await searchParams;

  return (
    <AuthPage
      title="Log in"
      intro={changed ? "Your password has been changed. Log in with the new one." : undefined}
      footer={
        <>
          <p><TextLink href="/forgot-password">Forgot your password?</TextLink></p>
          <p>New here? <TextLink href="/register">Create an account</TextLink></p>
          <p>Ordered without an account? <TextLink href="/orders">Find your order</TextLink></p>
        </>
      }
    >
      <ActionForm action={login} submitLabel="Log in">
        <FormField label="Email" name="email" type="email" required autoComplete="username" />
        <FormField label="Password" name="password" type="password" required autoComplete="current-password" />
      </ActionForm>
    </AuthPage>
  );
}
