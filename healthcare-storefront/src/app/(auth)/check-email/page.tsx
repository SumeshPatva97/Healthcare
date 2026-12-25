import type { Metadata } from "next";
import { AuthPage } from "@/components/auth-page";
import { TextLink } from "@/components/text-link";

export const metadata: Metadata = { title: "Check your email" };

export default function CheckEmailPage() {
  return (
    <AuthPage
      title="Check your email"
      intro="We have sent you a message with the next step. The link in it works for 24 hours."
      footer={<p>Nothing after a few minutes? Look in your spam folder, or <TextLink href="/login">log in</TextLink> to get a new link.</p>}
    />
  );
}
