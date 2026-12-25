import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { ActionForm } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { deviceName } from "@/lib/device";
import { formatDateTime } from "@/lib/labels";
import { required } from "../require";
import { endOtherSessions, endSession } from "./actions";
import { TwoFactor } from "./two-factor";

export const metadata: Metadata = { title: "Security" };

export default async function SecurityPage() {
  const [account, sessions] = await Promise.all([required(api.GET("/v1/store/account")), required(api.GET("/v1/store/account/sessions"))]);
  return (
    <>
      <h1 className="text-3xl font-extrabold">Security</h1>
      <Panel title="Two-factor login"><TwoFactor enabled={account.hasTwoFactor} /></Panel>
      <Panel title="Logged-in devices" intro="If you do not recognise one, log it out and change your password.">
        <ul className="divide-y divide-line">
          {sessions.data.map((session) => (
            <li key={session.id} className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-0">
              <div>
                <p className="font-semibold">{deviceName(session.device)} {session.current && <Badge tone="success">This device</Badge>}</p>
                <p className="text-sm text-muted">Last used {formatDateTime(session.lastSeenAt)}{session.ip && `, from ${session.ip}`}</p>
              </div>
              {!session.current && <ActionForm action={endSession.bind(null, session.id)} submitLabel="Log out" variant="secondary" className="space-y-2" />}
            </li>
          ))}
        </ul>
        {sessions.data.length > 1 && <ActionForm action={endOtherSessions} submitLabel="Log out all other devices" variant="danger" className="mt-4 space-y-2" />}
      </Panel>
    </>
  );
}
