"use client";

import { useState } from "react";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { FormState } from "@/lib/api/form";
import { confirmTwoFactor, startTwoFactor, turnOffTwoFactor, type SetupState } from "./actions";

/** Turning 2FA on renews the login and reloads the page data. The codes live here, so they stay on screen until saved. */
export function TwoFactor({ enabled }: { enabled: boolean }) {
  const [setup, setSetup] = useState<SetupState["setup"]>();
  const [codes, setCodes] = useState<string[]>();

  async function start(state: FormState, form: FormData) {
    const result = await startTwoFactor(state, form);
    if (result.setup) setSetup(result.setup);
    return result;
  }

  async function confirm(state: FormState, form: FormData) {
    const result = await confirmTwoFactor(state, form);
    if (result.recoveryCodes) {
      setCodes(result.recoveryCodes);
      setSetup(undefined);
    }
    return result;
  }

  if (codes) {
    return (
      <div className="space-y-5">
        <h3 className="font-bold">Save your recovery codes</h3>
        <p className="text-muted">Each code works once if you lose your phone. They will not be shown again.</p>
        <ul className="grid gap-2 rounded-xl bg-raised p-4 font-mono sm:grid-cols-2">
          {codes.map((code) => <li key={code}>{code}</li>)}
        </ul>
        <Button onClick={() => setCodes(undefined)}>I have saved them</Button>
      </div>
    );
  }

  if (enabled) {
    return (
      <div className="space-y-6">
        <p><Badge tone="success">On</Badge> <span className="text-muted">We ask for a code each time you log in.</span></p>
        <details>
          <summary className="min-h-11 cursor-pointer py-2 font-semibold text-accent-text">Turn off</summary>
          <div className="mt-3">
            <ActionForm action={turnOffTwoFactor} submitLabel="Turn off two-factor login" variant="danger">
              <FormField label="Password" name="password" type="password" required autoComplete="current-password" />
              <FormField label="Code" name="code" required autoComplete="one-time-code" hint="From your app, or a recovery code." />
            </ActionForm>
          </div>
        </details>
      </div>
    );
  }

  if (setup) {
    return (
      <div className="space-y-6">
        <p>1. Scan this with an authenticator app, such as Google Authenticator or Microsoft Authenticator.</p>
        <svg viewBox={`0 0 ${setup.qr.size} ${setup.qr.size}`} role="img" aria-label="QR code for your authenticator app" shapeRendering="crispEdges" className="size-52 rounded-xl">
          <rect width="100%" height="100%" fill="#ffffff" />
          <path d={setup.qr.path} fill="#000000" />
        </svg>
        <p className="text-muted">Cannot scan it? Enter this key in the app: <code className="break-all font-mono text-ink">{setup.secret.match(/.{1,4}/g)?.join(" ")}</code></p>
        <ActionForm key="confirm" action={confirm} submitLabel="Turn on">
          <FormField label="2. Enter the 6-digit code from the app" name="code" required inputMode="numeric" autoComplete="one-time-code" maxLength={6} />
        </ActionForm>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <p className="text-muted">Add a code from your phone to each login, so a stolen password is not enough.</p>
      <ActionForm key="start" action={start} submitLabel="Set up two-factor login">
        <FormField label="Password" name="password" type="password" required autoComplete="current-password" hint="To confirm it is you." />
      </ActionForm>
    </div>
  );
}
