import type { Metadata } from "next";
import { COMPLAINT_STATUS } from "@/app/complaints/labels";
import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";
import { required } from "../require";

export const metadata: Metadata = { title: "Complaints" };

export default async function AccountComplaintsPage({ searchParams }: PageProps<"/account/complaints">) {
  const page = Math.min(Math.max(1, Math.trunc(Number((await searchParams).page)) || 1), 10_000);
  const { data, meta } = await required(api.GET("/v1/store/grievances", { params: { query: { page } } }));
  const isLast = page * meta.pageSize >= meta.total;
  return (
    <>
      <h1 className="text-3xl font-extrabold">Complaints</h1>
      <p><TextLink href="/complaints">Send a new complaint</TextLink></p>
      <Panel title="Your complaints">
        {data.length === 0 && <p className="text-muted">You have not sent any complaints.</p>}
        <ul className="divide-y divide-line">
          {data.map((complaint) => (
            <li key={complaint.id} className="space-y-1 py-4 break-words first:pt-0 last:pb-0">
              <p className="flex flex-wrap items-center gap-2">
                <TextLink href={`/account/complaints/${complaint.id}`}>{complaint.subject}</TextLink>
                <Badge tone={COMPLAINT_STATUS[complaint.status].tone}>{COMPLAINT_STATUS[complaint.status].label}</Badge>
              </p>
              <p className="text-sm text-muted">{complaint.number}, sent {formatDate(complaint.createdAt)}</p>
            </li>
          ))}
        </ul>
      </Panel>
      {(page > 1 || !isLast) && (
        <nav aria-label="Pages" className="flex gap-4">
          {page > 1 && <TextLink href={`/account/complaints?page=${page - 1}`}>Newer</TextLink>}
          {!isLast && <TextLink href={`/account/complaints?page=${page + 1}`}>Older</TextLink>}
        </nav>
      )}
    </>
  );
}
