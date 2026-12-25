import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { ActionForm } from "@/components/ui/action-form";
import { stopNewsletter } from "../actions";

export const metadata: Metadata = { title: "Stop the newsletter", robots: { index: false } };

// Opening the link changes nothing by itself, because mail scanners open links too.
export default async function NewsletterPage({ searchParams }: PageProps<"/newsletter/unsubscribe">) {
  const { token } = await searchParams;
  if (typeof token !== "string") return <AuthPage title="This link is not complete" intro="Open the link from the email again, or copy all of it." />;
  return (
    <AuthPage title="Stop the newsletter" intro="Press the button and we will stop sending it to this address.">
      <ActionForm action={stopNewsletter} submitLabel="Stop the newsletter">
        <input type="hidden" name="token" value={token} />
      </ActionForm>
    </AuthPage>
  );
}
