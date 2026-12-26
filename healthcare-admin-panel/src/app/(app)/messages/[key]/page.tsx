import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { NoAccess, PageTitle, Panel } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { requireSession } from "@/lib/session";
import { resetText, saveText } from "../actions";

export const metadata: Metadata = { title: "Message text" };

export default async function MessageTextPage({ params }: PageProps<"/messages/[key]">) {
  const [session, { key }] = [await requireSession(), await params];
  const templates = await load(api.GET("/v1/admin/message-templates"));
  if (!templates) return <NoAccess />;
  const template = templates.data.find((row) => row.key === key);
  if (!template) notFound();
  const can = (permission: string) => session.permissions.includes(permission);

  return (
    <div className="max-w-3xl space-y-6">
      <PageTitle>{template.label}</PageTitle>
      <Panel title="Placeholders">
        <p className="text-muted">Write these with the brackets. Each message gets the real value.</p>
        <dl className="grid gap-x-6 gap-y-2 sm:grid-cols-[auto_1fr]">
          {template.placeholders.map(({ name, description }) => (
            <div key={name} className="contents">
              <dt className="font-mono font-semibold">{`{{${name}}}`}</dt>
              <dd className="mb-2 text-muted sm:mb-0">{description}</dd>
            </div>
          ))}
        </dl>
      </Panel>

      {template.texts.map((text) => {
        const isEmail = text.channel === "EMAIL";
        const hidden = <><input type="hidden" name="key" value={template.key} /><input type="hidden" name="channel" value={text.channel} /></>;
        return (
          <Panel key={text.channel} title={isEmail ? "Email" : "SMS"}>
            {can("notifications:update") ? (
              <ActionForm action={saveText} submitLabel={isEmail ? "Save email" : "Save SMS"}>
                {hidden}
                <FormSelect label="Send this message" name="enabled" required defaultValue={text.enabled ? "yes" : "no"} options={[{ value: "yes", label: "Yes" }, { value: "no", label: "No, switched off" }]} />
                {isEmail && <FormField label="Subject" name="subject" required maxLength={200} defaultValue={text.subject ?? ""} />}
                <FormTextArea label="Text" name="body" required rows={isEmail ? 12 : 4} maxLength={isEmail ? 5000 : 160} defaultValue={text.body} hint={isEmail ? undefined : "At most 160 characters. Longer messages cost more."} />
                {!isEmail && <FormField label="DLT template ID" name="dltTemplateId" maxLength={40} defaultValue={text.dltTemplateId ?? ""} hint="Telecom rules ask for this ID. The approved text must be the same as the text above." />}
              </ActionForm>
            ) : (
              <div className="space-y-2">
                {!text.enabled && <p className="font-semibold">Switched off</p>}
                {text.subject && <p className="font-semibold break-words">{text.subject}</p>}
                <p className="break-words whitespace-pre-line">{text.body}</p>
              </div>
            )}
            {text.changed && (
              <details>
                <summary className="min-h-11 cursor-pointer rounded-xl py-2 font-semibold">Standard text</summary>
                <div className="space-y-3 pt-2">
                  {text.default.subject && <p className="font-semibold break-words">{text.default.subject}</p>}
                  <p className="break-words whitespace-pre-line">{text.default.body}</p>
                  {can("notifications:delete") && <ActionForm action={resetText} submitLabel="Use the standard text again" variant="secondary">{hidden}</ActionForm>}
                </div>
              </details>
            )}
          </Panel>
        );
      })}
    </div>
  );
}
