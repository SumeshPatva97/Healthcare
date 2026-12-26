import type { Metadata } from "next";
import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { DataTable } from "@/components/ui/data-table";
import { NoAccess, PageTitle, textLink } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { MessageTabs } from "./tabs";

export const metadata: Metadata = { title: "Messages" };
const CHANNELS = { EMAIL: "Email", SMS: "SMS" };

export default async function MessagesPage() {
  const templates = await load(api.GET("/v1/admin/message-templates"));
  if (!templates) return <NoAccess />;
  return (
    <div className="space-y-6">
      <PageTitle>Messages</PageTitle>
      <MessageTabs current="/messages" />
      <p className="text-muted">These messages are sent by themselves when something happens to an order, quote, return or complaint.</p>
      <DataTable
        caption="Message texts"
        rows={templates.data}
        rowKey={(row) => row.key}
        empty="No messages."
        columns={[
          { header: "Message", cell: (row) => <Link href={`/messages/${row.key}`} className={textLink}>{row.label}</Link> },
          { header: "Sent by", cell: (row) => row.texts.map(({ channel }) => CHANNELS[channel]).join(" and ") },
          { header: "Text", cell: (row) => (row.texts.some(({ changed }) => changed) ? "Changed" : <span className="text-muted">Standard</span>) },
          {
            header: "Switched off",
            cell: (row) => {
              const off = row.texts.filter(({ enabled }) => !enabled);
              return off.length ? <Badge tone="warning">{off.map(({ channel }) => CHANNELS[channel]).join(" and ")} off</Badge> : <span className="text-muted">No</span>;
            },
          },
        ]}
      />
    </div>
  );
}
