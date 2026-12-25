import type { Metadata } from "next";
import { Panel } from "@/components/panel";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { APPLICATION_STATUS, BUSINESS_TYPES, DOCUMENT_KINDS, formatDate, optionsOf, type Application } from "@/lib/labels";
import { required } from "../require";
import { acceptInvitation, apply, cancelInvitation, declineInvitation, deleteDocument, inviteMember, removeMember, resubmit, uploadDocument } from "./actions";

export const metadata: Metadata = { title: "Business account" };

function ApplicationFields({ application }: { application?: Application }) {
  return (
    <>
      <FormField label="Legal business name" name="legalName" required maxLength={200} autoComplete="organization" defaultValue={application?.legalName} hint="As written on your GST certificate." />
      <FormField label="GSTIN" name="gstin" required minLength={15} maxLength={15} autoCapitalize="characters" spellCheck={false} defaultValue={application?.gstin} />
      <FormSelect label="Business type" name="businessType" required defaultValue={application?.businessType ?? ""} options={[{ value: "", label: "Choose a type" }, ...optionsOf(BUSINESS_TYPES)]} />
      <FormField label="Contact person" name="contactName" required maxLength={120} autoComplete="name" defaultValue={application?.contactName} />
      <FormField label="Contact mobile number" name="contactPhone" type="tel" required autoComplete="tel" defaultValue={application?.contactPhone} />
    </>
  );
}

function Documents({ application }: { application: Application }) {
  const open = ["SUBMITTED", "INFO_REQUESTED", "REJECTED"].includes(application.status);
  const missing = !application.documents.some(({ kind }) => kind === "GST_CERTIFICATE");
  return (
    <Panel title="Documents" intro={open && missing ? "Add your GST certificate. We cannot approve the account without it." : undefined}>
      {application.documents.length > 0 && (
        <ul className="mb-6 divide-y divide-line">
          {application.documents.map((document) => (
            <li key={document.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
              <div className="min-w-0">
                <p className="font-semibold">{DOCUMENT_KINDS[document.kind]}</p>
                <p className="text-sm break-all text-muted">{document.fileName}, added {formatDate(document.createdAt)}</p>
              </div>
              {open && <ActionForm action={deleteDocument.bind(null, application.id, document.id)} submitLabel="Delete" variant="danger" className="space-y-2" />}
            </li>
          ))}
        </ul>
      )}
      {open && application.documents.length < 10 && (
        <ActionForm action={uploadDocument.bind(null, application.id)} submitLabel="Add document" variant="secondary">
          <FormSelect label="What is it?" name="kind" required defaultValue="GST_CERTIFICATE" options={optionsOf(DOCUMENT_KINDS)} />
          <FormField label="File" name="file" type="file" required accept=".pdf,.jpg,.jpeg,.png" className="block min-h-11 w-full rounded-xl border border-control bg-surface p-2 text-ink" hint="PDF, JPEG or PNG, up to 5 MB. Only our review team can open it." />
        </ActionForm>
      )}
    </Panel>
  );
}

async function Members({ application }: { application: Application }) {
  const params = { path: { id: application.id } };
  const [{ data }, invitations] = await Promise.all([
    required(api.GET("/v1/store/business-applications/{id}/members", { params })),
    required(api.GET("/v1/store/business-applications/{id}/invitations", { params })),
  ]);
  return (
    <Panel title="People who can buy" intro="They order with their own login, at your business prices.">
      <ul className="mb-6 divide-y divide-line">
        {data.map((member) => (
          <li key={member.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
            <div className="min-w-0">
              <p className="font-semibold">{member.name} {member.role === "OWNER" && <Badge>Owner</Badge>}</p>
              <p className="text-sm break-all text-muted">{member.email}</p>
            </div>
            {member.role !== "OWNER" && <ActionForm action={removeMember.bind(null, application.id, member.id)} submitLabel="Remove" variant="danger" className="space-y-2" />}
          </li>
        ))}
      </ul>
      {invitations.data.length > 0 && (
        <div className="mb-6 space-y-3">
          <h3 className="font-bold">Invited, not joined yet</h3>
          <p className="text-sm text-muted">Only people with a Healtheasy account can accept. We cannot tell you who has one.</p>
          <ul className="divide-y divide-line">
            {invitations.data.map((invitation) => (
              <li key={invitation.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
                <div className="min-w-0">
                  <p className="font-semibold break-all">{invitation.email}</p>
                  <p className="text-sm text-muted">Invited {formatDate(invitation.invitedAt)}, open until {formatDate(invitation.expiresAt)}</p>
                </div>
                <ActionForm action={cancelInvitation.bind(null, application.id, invitation.id)} submitLabel="Cancel invitation" variant="secondary" className="space-y-2" />
              </li>
            ))}
          </ul>
        </div>
      )}
      {application.status === "APPROVED" && (
        <ActionForm action={inviteMember.bind(null, application.id)} submitLabel="Invite">
          <FormField label="Email of the person to invite" name="email" type="email" required autoComplete="off" hint="They can accept for 30 days. They can buy after they accept." />
        </ActionForm>
      )}
    </Panel>
  );
}

function ApplicationPanel({ application }: { application: Application }) {
  const status = APPLICATION_STATUS[application.status];
  const editable = application.role === "OWNER" && (application.status === "INFO_REQUESTED" || application.status === "REJECTED");
  return (
    <>
      <Panel title={application.legalName}>
        <div className="space-y-4">
          <p><Badge tone={status.tone}>{status.label}</Badge></p>
          <p className="text-muted">{application.role === "OWNER" || application.status === "APPROVED" ? status.meaning : "Business prices are not available right now. Please ask the business owner."}</p>
          {application.note && (
            <div className="rounded-xl bg-raised p-4">
              <p className="font-semibold">Message from our team</p>
              <p className="mt-1 whitespace-pre-line">{application.note}</p>
            </div>
          )}
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-1">
            <dt className="text-muted">GSTIN</dt>
            <dd>{application.gstin}</dd>
            <dt className="text-muted">Type</dt>
            <dd>{BUSINESS_TYPES[application.businessType]}</dd>
            <dt className="text-muted">Sent</dt>
            <dd>{formatDate(application.submittedAt)}</dd>
          </dl>
          {editable && (
            <div className="pt-4">
              <ActionForm action={resubmit.bind(null, application.id)} submitLabel="Send again"><ApplicationFields application={application} /></ActionForm>
            </div>
          )}
        </div>
      </Panel>
      {application.role === "OWNER" && <Documents application={application} />}
      {application.role === "OWNER" && (application.status === "APPROVED" || application.status === "SUSPENDED") && <Members application={application} />}
    </>
  );
}

export default async function BusinessPage() {
  const [applications, invitations] = await Promise.all([
    required(api.GET("/v1/store/business-applications")),
    required(api.GET("/v1/store/account/business-invitations")),
  ]);
  // A refused application is corrected and sent again, not started over.
  const canApply = applications.data.length === 0;
  return (
    <>
      <h1 className="text-3xl font-extrabold">Business account</h1>
      {invitations.data.map((invitation) => (
        <Panel key={invitation.id} title={`${invitation.legalName} has invited you`} intro="Accept to order for them at their business prices. Accept only if you know this business.">
          <div className="flex flex-wrap gap-3">
            <ActionForm action={acceptInvitation.bind(null, invitation.id)} submitLabel="Accept" className="space-y-2" />
            <ActionForm action={declineInvitation.bind(null, invitation.id)} submitLabel="Decline" variant="secondary" className="space-y-2" />
          </div>
        </Panel>
      ))}
      {applications.data.map((application) => <ApplicationPanel key={application.id} application={application} />)}
      {canApply && (
        <Panel title="Apply for business prices" intro="For shops, pharmacies, clinics, gyms and other registered businesses. Next, you will add your GST certificate.">
          <ActionForm action={apply} submitLabel="Send application"><ApplicationFields /></ActionForm>
        </Panel>
      )}
    </>
  );
}
