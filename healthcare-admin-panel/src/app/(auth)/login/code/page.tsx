import type { Metadata } from "next";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { skipIfLoggedIn } from "@/lib/session";
import { enterCode, logOut } from "../../actions";

export const metadata: Metadata = { title: "Two-factor code" };

export default async function CodePage() {
  await skipIfLoggedIn("two_factor");
  return (
    <>
      <h1 className="text-2xl font-extrabold">Enter your code</h1>
      <ActionForm action={enterCode} submitLabel="Continue">
        <FormField label="Two-factor code" name="code" autoComplete="one-time-code" autoFocus required hint="From your authenticator app. If you lost your phone, enter a recovery code." />
      </ActionForm>
      <form action={logOut}>
        <button type="submit" className="min-h-11 font-semibold text-accent-text underline">Use another account</button>
      </form>
    </>
  );
}
