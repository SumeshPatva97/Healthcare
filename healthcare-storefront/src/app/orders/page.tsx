import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { findOrder } from "./actions";

export const metadata: Metadata = { title: "Find your order" };

export default function FindOrderPage() {
  return (
    <AuthPage
      title="Find your order"
      intro="We email you a link that opens your order."
      footer={<p>Ordered with an account? <TextLink href="/account/orders">See your orders</TextLink></p>}
    >
      <ActionForm action={findOrder} submitLabel="Email me the link">
        <FormField label="Order number" name="number" required maxLength={20} autoComplete="off" autoCapitalize="characters" spellCheck={false} hint="It looks like HE-7K3M-9QXD and is in our messages to you." />
        <FormField label="Email used for the order" name="email" type="email" required autoComplete="email" />
      </ActionForm>
    </AuthPage>
  );
}
