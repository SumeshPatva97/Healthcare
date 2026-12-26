import type { Metadata } from "next";
import { ComplaintView } from "@/app/complaints/complaint-view";
import { api } from "@/lib/api/server";
import { required } from "../../require";

export const metadata: Metadata = { title: "Your complaint" };

export default async function AccountComplaintPage({ params, searchParams }: PageProps<"/account/complaints/[id]">) {
  const [{ id }, { sent }] = await Promise.all([params, searchParams]);
  // The API answers "not found" to a visitor without a login, who should see the login page instead.
  await required(api.GET("/v1/store/account"));
  const complaint = await required(api.GET("/v1/store/grievances/{id}", { params: { path: { id } } }));
  return <ComplaintView complaint={complaint} justSent={sent === "yes"} />;
}
