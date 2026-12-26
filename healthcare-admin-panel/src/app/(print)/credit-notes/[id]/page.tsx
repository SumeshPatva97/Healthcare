import type { Metadata } from "next";
import { TaxDocument } from "@/components/tax-document";
import { NoDocument } from "@/components/no-document";
import { api, load } from "@/lib/api/server";

export const metadata: Metadata = { title: "Credit note" };

export default async function CreditNotePage({ params }: PageProps<"/credit-notes/[id]">) {
  const note = await load(api.GET("/v1/admin/credit-notes/{id}", { params: { path: { id: (await params).id } } }));
  return note ? <TaxDocument document={note} /> : <NoDocument />;
}
