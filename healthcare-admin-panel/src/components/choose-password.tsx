import Link from "next/link";
import type { FormAction } from "@/lib/api/form";
import { ActionForm, FormField } from "./ui/action-form";

type ChoosePasswordProps = { title: string; intro?: string; token: string | string[] | undefined; action: FormAction };

export function ChoosePassword({ title, intro, token, action }: ChoosePasswordProps) {
  return (
    <>
      <h1 className="text-2xl font-extrabold">{title}</h1>
      {typeof token === "string" && token ? (
        <>
          {intro && <p>{intro}</p>}
          <ActionForm action={action} submitLabel="Save password">
            <input type="hidden" name="token" value={token} />
            <FormField label="New password" name="password" type="password" autoComplete="new-password" minLength={12} required hint="At least 12 characters. A few unrelated words work well." />
            <FormField label="New password again" name="passwordAgain" type="password" autoComplete="new-password" required />
          </ActionForm>
        </>
      ) : (
        <p>This link is not complete. Open it again from the email.</p>
      )}
      <Link href="/login" className="inline-block font-semibold text-accent-text underline">Back to login</Link>
    </>
  );
}
