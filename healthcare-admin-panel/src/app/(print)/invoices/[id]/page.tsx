import type { Metadata } from "next";
import { TaxDocument } from "@/components/tax-document";
import { NoDocument } from "@/components/no-document";
import { api, load } from "@/lib/api/server";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params }: PageProps<"/invoices/[id]">) {
  const invoice = await load(api.GET("/v1/admin/invoices/{id}", { params: { path: { id: (await params).id } } }));
  return invoice ? <TaxDocument document={invoice} /> : <NoDocument />;
}
