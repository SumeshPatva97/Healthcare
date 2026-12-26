import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormTextArea } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { formatDateTime } from "@/lib/labels";
import { replyToComplaint } from "./actions";
import { COMPLAINT_CATEGORIES, COMPLAINT_STATUS, type Complaint } from "./labels";

type ComplaintViewProps = { complaint: Complaint; /** Only in a guest's link. */ accessKey?: string; justSent: boolean };

export function ComplaintView({ complaint, accessKey, justSent }: ComplaintViewProps) {
  const { status, order, acknowledgedAt } = complaint;
  const settled = status === "RESOLVED";
  return (
    <>
      <div className="space-y-2">
        <h1 className="text-3xl font-extrabold text-balance">Complaint {complaint.number}</h1>
        <Badge tone={COMPLAINT_STATUS[status].tone}>{COMPLAINT_STATUS[status].label}</Badge>
      </div>
      {justSent && (
        <p role="status" className="rounded-2xl border border-line bg-raised p-5">
          We have your complaint. {accessKey ? "We also emailed you a link to this page. Only people with the link can open it." : "You can find it in your account at any time."}
        </p>
      )}
      <Panel title={complaint.subject} intro={`About: ${COMPLAINT_CATEGORIES[complaint.category]}`}>
        <div className="space-y-2">
          {order && <p>Order {accessKey ? order.number : <TextLink href={`/account/orders/${order.id}`}>{order.number}</TextLink>}</p>}
          {!settled && !acknowledgedAt && <p>We will answer by {formatDateTime(complaint.acknowledgeBy)}.</p>}
          {settled && complaint.resolvedAt ? <p>Settled {formatDateTime(complaint.resolvedAt)}.</p> : <p>We will settle this by {formatDateTime(complaint.resolveBy)}.</p>}
        </div>
      </Panel>
      <Panel title="Messages">
        <ol className="space-y-4">
          {complaint.messages.map((message, index) => (
            <li key={index} className={`rounded-xl border border-line p-4 ${message.fromTeam ? "bg-raised" : ""}`}>
              <p className="font-semibold">{message.fromTeam ? "Healtheasy" : "You"}</p>
              <p className="text-sm text-muted">{formatDateTime(message.createdAt)}</p>
              <p className="mt-2 break-words whitespace-pre-line">{message.body}</p>
            </li>
          ))}
        </ol>
      </Panel>
      <Panel title="Reply" intro={settled ? "Not happy with the answer? Reply here and we will open the complaint again." : undefined}>
        <ActionForm action={replyToComplaint} submitLabel="Send reply">
          <input type="hidden" name="id" value={complaint.id} />
          {accessKey && <input type="hidden" name="key" value={accessKey} />}
          <FormTextArea label="Your message" name="message" required rows={5} maxLength={3000} />
        </ActionForm>
      </Panel>
    </>
  );
}
