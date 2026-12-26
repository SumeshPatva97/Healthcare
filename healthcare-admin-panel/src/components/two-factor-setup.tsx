"use client";

import Link from "next/link";
import { useActionState, useEffect, useRef } from "react";
import { confirmTwoFactor, startTwoFactor, type SetupState } from "@/app/(auth)/actions";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";

export function TwoFactorSetup({ alreadyOn }: { alreadyOn: boolean }) {
  const [setup, start, starting] = useActionState<SetupState>(startTwoFactor, {});
  const [result, confirm, confirming] = useActionState<SetupState, FormData>(confirmTwoFactor, {});
  const form = useRef<HTMLFormElement>(null);
  useEffect(() => {
    if (result.fields) form.current?.querySelector<HTMLElement>("[aria-invalid=true]")?.focus();
  }, [result]);

  if (result.recoveryCodes) {
    return (
      <div className="space-y-5">
        <p role="status" className="font-semibold text-success">Two-factor login is on.</p>
        <p>Save these recovery codes somewhere safe, away from your phone. Each one works once if you lose your phone. They will not be shown again.</p>
        <ul aria-label="Recovery codes" className="grid grid-cols-1 gap-2 rounded-xl bg-raised p-4 font-mono sm:grid-cols-2">
          {result.recoveryCodes.map((code) => <li key={code}>{code}</li>)}
        </ul>
        <Link href="/" className="inline-flex min-h-11 items-center rounded-xl bg-accent px-5 font-semibold text-on-accent hover:bg-accent-hover">
          I have saved them
        </Link>
      </div>
    );
  }
  if (alreadyOn) {
    return (
      <p>
        Two-factor login is already on. <Link href="/" className="font-semibold text-accent-text underline">Go to the overview</Link>
      </p>
    );
  }
  if (!setup.secret || !setup.qr) {
    return (
      <form action={start} className="space-y-5">
        <p>You need an authenticator app on your phone, such as Google Authenticator or Microsoft Authenticator.</p>
        {setup.message && <p role="alert" className="text-danger">{setup.message}</p>}
        <Button type="submit" loading={starting}>Show the QR code</Button>
      </form>
    );
  }
  return (
    <form ref={form} action={confirm} className="space-y-5">
      <p>Scan this code with your authenticator app, then enter the 6-digit code it shows.</p>
      <svg viewBox={`0 0 ${setup.qr.size} ${setup.qr.size}`} role="img" aria-label="QR code for your authenticator app" className="size-56 rounded-xl" shapeRendering="crispEdges">
        <rect width="100%" height="100%" fill="#ffffff" />
        <path d={setup.qr.path} fill="#000000" />
      </svg>
      <p className="text-sm text-muted">
        Cannot scan it? Enter this key in the app: <code className="break-all font-mono text-ink">{setup.secret}</code>
      </p>
      <Field label="Code from the app" name="code" inputMode="numeric" autoComplete="one-time-code" required error={result.fields?.code} />
      {result.message && !result.fields?.code && <p role="alert" className="text-danger">{result.message}</p>}
      <Button type="submit" loading={confirming}>Turn on</Button>
    </form>
  );
}
