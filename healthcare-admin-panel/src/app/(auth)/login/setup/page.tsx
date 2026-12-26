import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TwoFactorSetup } from "@/components/two-factor-setup";
import { getSession, pathForStage } from "@/lib/session";

export const metadata: Metadata = { title: "Set up two-factor login" };

export default async function SetupPage() {
  const session = await getSession();
  if (!session) redirect("/login");
  if (session.stage === "two_factor") redirect(pathForStage(session.stage));
  // No redirect once 2FA is on: this page is still showing the recovery codes.
  return (
    <>
      <h1 className="text-2xl font-extrabold">Set up two-factor login</h1>
      <TwoFactorSetup alreadyOn={session.hasTwoFactor} />
    </>
  );
}
