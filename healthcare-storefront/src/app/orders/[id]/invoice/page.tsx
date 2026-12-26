import type { Metadata } from "next";
import { required } from "@/app/account/require";
import { TaxDocument } from "@/components/orders/tax-document";
import { api } from "@/lib/api/server";
import { keyFrom } from "@/lib/order-data";

export const metadata: Metadata = { title: "Invoice" };

export default async function InvoicePage({ params, searchParams }: PageProps<"/orders/[id]/invoice">) {
  const [path, query] = await Promise.all([params, searchParams]);
  return <TaxDocument document={await required(api.GET("/v1/store/orders/{id}/invoice", { params: { path, query: { key: keyFrom(query.key) } } }))} />;
}
