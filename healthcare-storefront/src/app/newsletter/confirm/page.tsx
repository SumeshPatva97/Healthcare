import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { ActionForm } from "@/components/ui/action-form";
import { confirmNewsletter } from "../actions";

export const metadata: Metadata = { title: "Confirm your newsletter sign-up", robots: { index: false } };

// Opening the link changes nothing by itself, because mail scanners open links too.
export default async function NewsletterPage({ searchParams }: PageProps<"/newsletter/confirm">) {
  const { token } = await searchParams;
  if (typeof token !== "string") return <AuthPage title="This link is not complete" intro="Open the link from the email again, or copy all of it." />;
  return (
    <AuthPage title="Confirm your newsletter sign-up" intro="Press the button to start receiving the Healtheasy newsletter.">
      <ActionForm action={confirmNewsletter} submitLabel="Confirm">
        <input type="hidden" name="token" value={token} />
      </ActionForm>
    </AuthPage>
  );
}
