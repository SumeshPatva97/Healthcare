import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { api, load } from "@/lib/api/server";
import { ComplaintView } from "../complaint-view";

export const metadata: Metadata = { title: "Your complaint", robots: { index: false } };

export default async function GuestComplaintPage({ params, searchParams }: PageProps<"/complaints/[id]">) {
  const [{ id }, { key, sent }] = await Promise.all([params, searchParams]);
  const accessKey = typeof key === "string" ? key : undefined;
  const complaint = await load(api.GET("/v1/store/grievances/{id}", { params: { path: { id }, query: { key: accessKey } } }));
  if (!complaint) notFound();
  return (
    <div className="mx-auto max-w-2xl space-y-6">
      <ComplaintView complaint={complaint} accessKey={accessKey} justSent={sent === "yes"} />
    </div>
  );
}
