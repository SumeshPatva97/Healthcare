import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { api } from "@/lib/api/server";
import { sendComplaint } from "./actions";
import { COMPLAINT_CATEGORIES } from "./labels";

export const metadata: Metadata = { title: "Complaints", description: "Send a complaint to Healtheasy and follow the answer." };

export default async function ComplaintsPage({ searchParams }: PageProps<"/complaints">) {
  const { order } = await searchParams;
  // Guests may complain too, so not being logged in is no problem here.
  const [{ data: support }, { data: account }] = await Promise.all([api.GET("/v1/store/support"), api.GET("/v1/store/account")]);
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <h1 className="text-3xl font-extrabold">Complaints</h1>
      <p className="text-muted">Tell us what went wrong. We answer within 48 hours and settle every complaint within one month.</p>
      {support && (support.grievanceOfficer || support.email || support.phone) && (
        <Panel title="Who handles your complaint">
          <dl className="space-y-3">
            {support.grievanceOfficer && <div><dt className="text-sm text-muted">Grievance officer</dt><dd className="font-semibold break-words whitespace-pre-line">{support.grievanceOfficer}</dd></div>}
            {support.legalName && <div><dt className="text-sm text-muted">Company</dt><dd className="font-semibold break-words">{support.legalName}</dd></div>}
            {support.email && <div><dt className="text-sm text-muted">Email</dt><dd className="break-all"><TextLink href={`mailto:${support.email}`}>{support.email}</TextLink></dd></div>}
            {support.phone && <div><dt className="text-sm text-muted">Phone</dt><dd><TextLink href={`tel:${support.phone.replaceAll(/[^\d+]/g, "")}`}>{support.phone}</TextLink></dd></div>}
          </dl>
        </Panel>
      )}
      <Panel title="Send a complaint" intro={account ? <>You can follow it in <TextLink href="/account/complaints">your account</TextLink>.</> : "You do not need an account. We email you a link to follow it."}>
        <ActionForm action={sendComplaint} submitLabel="Send complaint">
          {/* Hidden from people. Programs that fill in every box give themselves away here. */}
          <div className="hidden" aria-hidden="true">
            <input name="website" tabIndex={-1} autoComplete="off" aria-label="Leave this empty" />
          </div>
          <FormSelect label="What is it about?" name="category" required defaultValue="" options={[{ value: "", label: "Choose one" }, ...Object.entries(COMPLAINT_CATEGORIES).map(([value, label]) => ({ value, label }))]} />
          <FormField label="Order number" name="orderNumber" maxLength={40} defaultValue={typeof order === "string" ? order.slice(0, 40) : ""} hint="It is in the email about your order." />
          <FormField label="Subject" name="subject" required maxLength={200} />
          <FormTextArea label="What happened, and what should we do?" name="message" required rows={6} maxLength={2900} hint="Do not write card numbers, PINs or passwords." />
          <FormField label="Your name" name="name" required maxLength={120} autoComplete="name" defaultValue={account?.name} />
          <FormField label="Email" name="email" type="email" required autoComplete="email" defaultValue={account?.email} />
          <FormField label="Mobile number" name="phone" type="tel" autoComplete="tel" defaultValue={account?.phone ?? ""} />
          <p className="text-sm text-muted">We use these details only to handle your complaint. See our <TextLink href="/policies/privacy-policy">privacy policy</TextLink>.</p>
        </ActionForm>
      </Panel>
    </div>
  );
}
