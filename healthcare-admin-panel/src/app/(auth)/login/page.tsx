import type { Metadata } from "next";
import Link from "next/link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { skipIfLoggedIn } from "@/lib/session";
import { logIn } from "../actions";

export const metadata: Metadata = { title: "Log in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  await skipIfLoggedIn(null);
  const { ready } = await searchParams;
  return (
    <>
      <h1 className="text-2xl font-extrabold">Log in</h1>
      {ready && <p role="status" className="text-success">Your password is saved. Log in to continue.</p>}
      <ActionForm action={logIn} submitLabel="Log in">
        <FormField label="Email" name="email" type="email" autoComplete="username" required />
        <FormField label="Password" name="password" type="password" autoComplete="current-password" required />
      </ActionForm>
      <Link href="/forgot-password" className="inline-block font-semibold text-accent-text underline">Forgot your password?</Link>
    </>
  );
}
