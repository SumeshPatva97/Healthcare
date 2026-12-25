import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { askForReset } from "../actions";

export const metadata: Metadata = { title: "Reset your password" };

export default function ForgotPasswordPage() {
  return (
    <>
      <h1 className="text-2xl font-extrabold">Reset your password</h1>
      <ActionForm action={askForReset} submitLabel="Send the link">
        <FormField label="Email" name="email" type="email" autoComplete="username" required />
      </ActionForm>
      <Link href="/login" className="inline-block font-semibold text-accent-text underline">Back to login</Link>
    </>
  );
}
