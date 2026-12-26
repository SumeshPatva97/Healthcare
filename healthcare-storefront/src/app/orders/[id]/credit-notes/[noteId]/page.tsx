import type { Metadata } from "next";
import { required } from "@/app/account/require";
import { TaxDocument } from "@/components/orders/tax-document";
import { api } from "@/lib/api/server";
import { keyFrom } from "@/lib/order-data";

export const metadata: Metadata = { title: "Credit note" };

export default async function CreditNotePage({ params, searchParams }: PageProps<"/orders/[id]/credit-notes/[noteId]">) {
  const [path, query] = await Promise.all([params, searchParams]);
  return <TaxDocument document={await required(api.GET("/v1/store/orders/{id}/credit-notes/{noteId}", { params: { path, query: { key: keyFrom(query.key) } } }))} />;
}
