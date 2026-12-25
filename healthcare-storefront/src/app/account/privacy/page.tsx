import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { ActionForm, FormCheckbox, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { formatDate, optionsOf, REQUEST_STATUS, REQUEST_TYPES } from "@/lib/labels";
import { required } from "../require";
import { askAboutData, saveConsents } from "./actions";

export const metadata: Metadata = { title: "Privacy" };

export default async function PrivacyPage() {
  const [consents, requests] = await Promise.all([required(api.GET("/v1/store/account/consents")), required(api.GET("/v1/store/privacy-requests"))]);
  const consent = (purpose: string) => consents.data.find((row) => row.purpose === purpose);
  const terms = consent("TERMS");
  return (
    <>
      <h1 className="text-3xl font-extrabold">Privacy</h1>
      <Panel title="Marketing messages" intro="Messages about your account and orders are always sent.">
        <ActionForm action={saveConsents} submitLabel="Save choices" className="space-y-3">
          <FormCheckbox name="marketingEmail" label="Offers and new products by email" defaultChecked={consent("MARKETING_EMAIL")?.granted} />
          <FormCheckbox name="marketingSms" label="Offers and new products by SMS" defaultChecked={consent("MARKETING_SMS")?.granted} />
        </ActionForm>
        {terms?.changedAt && <p className="mt-5 text-sm text-muted">You accepted the terms and the privacy policy on {formatDate(terms.changedAt)}.</p>}
      </Panel>
      <Panel title="Your data" intro="Ask us for a copy of your data, a correction, or to delete your account. We answer within 30 days.">
        {requests.data.length > 0 && (
          <ul className="mb-6 divide-y divide-line">
            {requests.data.map((request) => (
              <li key={request.id} className="py-4 first:pt-0">
                <p className="flex flex-wrap items-center gap-2 font-semibold">
                  {REQUEST_TYPES[request.type]} <Badge tone={REQUEST_STATUS[request.status].tone}>{REQUEST_STATUS[request.status].label}</Badge>
                </p>
                <p className="text-sm text-muted">
                  Sent {formatDate(request.createdAt)}. {request.status === "OPEN" ? `We will answer by ${formatDate(request.dueAt)}.` : request.resolution}
                </p>
              </li>
            ))}
          </ul>
        )}
        <ActionForm action={askAboutData} submitLabel="Send request">
          <FormSelect label="What do you need?" name="type" required defaultValue="" options={[{ value: "", label: "Choose one" }, ...optionsOf(REQUEST_TYPES)]} />
          <FormTextArea label="Details" name="details" maxLength={1000} hint="For a correction, tell us what is wrong and what it should say." />
        </ActionForm>
      </Panel>
    </>
  );
}
