import type { Metadata } from "next";
import { ActionForm } from "@/components/ui/action-form";
import { Badge, type Tone } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { ListFilters, NoAccess, Pager, PageTitle } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { formatDateTime } from "@/lib/labels";
import { listQuery } from "@/lib/search-params";
import { requireSession } from "@/lib/session";
import { retryMessage } from "../actions";
import { MessageTabs, OUTBOX } from "../tabs";

export const metadata: Metadata = { title: "Sent and failed messages" };

const STATUSES = ["FAILED", "PENDING", "SENT", "SKIPPED"] as const;
const messageStatus: Record<(typeof STATUSES)[number], { label: string; tone: Tone }> = {
  FAILED: { label: "Failed", tone: "danger" },
  PENDING: { label: "Waiting", tone: "warning" },
  SENT: { label: "Sent", tone: "success" },
  SKIPPED: { label: "Not needed", tone: "neutral" },
};

export default async function OutboxPage({ searchParams }: PageProps<"/messages/outbox">) {
  const [session, query] = [await requireSession(), listQuery(await searchParams, STATUSES)];
  const { page, status } = query;
  const messages = await load(api.GET("/v1/admin/messages", { params: { query: { page, status } } }));
  if (!messages) return <NoAccess />;
  const canRetry = session.permissions.includes("notifications:update");
  return (
    <div className="space-y-6">
      <PageTitle>Messages</PageTitle>
      <MessageTabs current={OUTBOX} />
      <p className="text-muted">A message that cannot be sent is tried 6 times over about 5 hours. After that it is shown here as failed. Sent messages are deleted after 90 days.</p>
      <ListFilters status={status} statuses={STATUSES.map((value) => ({ value, label: messageStatus[value].label }))} />
      <DataTable
        caption="Messages"
        rows={messages.data}
        rowKey={(row) => row.id}
        empty="No messages here."
        columns={[
          { header: "Message", cell: (row) => row.label },
          { header: "To", cell: (row) => <span className="break-all">{row.recipient}</span> },
          { header: "Status", cell: (row) => <Badge tone={messageStatus[row.status].tone}>{messageStatus[row.status].label}</Badge> },
          { header: "Time", cell: (row) => formatDateTime(row.sentAt ?? row.createdAt) },
          {
            header: "Details",
            cell: (row) => (
              <div className="space-y-2">
                {row.lastError && <p className="break-words">{row.lastError}</p>}
                {row.status === "PENDING" && row.attempts > 0 && <p className="text-muted">Next try {formatDateTime(row.nextAttemptAt)}</p>}
                {canRetry && row.status === "FAILED" && (
                  <ActionForm action={retryMessage} submitLabel="Retry" variant="secondary" className="space-y-2">
                    <input type="hidden" name="id" value={row.id} />
                  </ActionForm>
                )}
              </div>
            ),
          },
        ]}
      />
      <Pager meta={messages.meta} query={{ status }} />
    </div>
  );
}
