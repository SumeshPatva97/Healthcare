import type { Metadata } from "next";
import { ChoosePassword } from "@/components/choose-password";
import { resetPassword } from "../actions";

export const metadata: Metadata = { title: "Choose a new password", referrer: "no-referrer" };

export default async function ResetPasswordPage({ searchParams }: PageProps<"/reset-password">) {
  return <ChoosePassword title="Choose a new password" token={(await searchParams).token} action={resetPassword} />;
}
