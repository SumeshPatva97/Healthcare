import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { AuthPage } from "@/components/auth-page";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { api } from "@/lib/api/server";
import { enterCode, logout } from "../actions";

export const metadata: Metadata = { title: "Enter your code" };

export default async function TwoFactorPage() {
  const { data } = await api.GET("/v1/store/auth/session");
  if (data?.stage !== "two_factor") redirect("/login");
  return (
    <AuthPage
      title="Enter your code"
      intro="Open your authenticator app and enter the 6-digit code for Healtheasy."
      footer={
        <form action={logout}>
          <button type="submit" className="min-h-11 font-semibold text-accent-text underline underline-offset-4">Use a different account</button>
        </form>
      }
    >
      <ActionForm action={enterCode} submitLabel="Continue">
        <FormField label="Code" name="code" required autoComplete="one-time-code" hint="Lost your phone? Enter one of your recovery codes instead." />
      </ActionForm>
    </AuthPage>
  );
}
