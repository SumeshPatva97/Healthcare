import type { Metadata } from "next";
import { ChoosePassword } from "@/components/choose-password";
import { acceptInvite } from "../actions";

export const metadata: Metadata = { title: "Join Healtheasy Admin", referrer: "no-referrer" };

export default async function AcceptInvitePage({ searchParams }: PageProps<"/accept-invite">) {
  return <ChoosePassword title="Join Healtheasy Admin" intro="Choose a password for your new account." token={(await searchParams).token} action={acceptInvite} />;
}
