import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { PaymentWindow } from "@/components/orders/payment-window";
import { api } from "@/lib/api/server";
import { findOrder, keyFrom } from "@/lib/order-data";
import { orderPath } from "@/lib/orders";

export const metadata: Metadata = { title: "Payment" };

export default async function PayPage({ params, searchParams }: PageProps<"/orders/[id]/pay">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const key = keyFrom(query.key);
  const order = await findOrder(id, key);
  if (!order.can.pay) redirect(orderPath(id, key));
  // Safe to repeat: an order has one payment, however often this page is opened.
  const answer = await api.POST("/v1/store/orders/{id}/pay", { params: { path: { id }, query: { key } } }).catch(() => null);
  return <PaymentWindow order={order} accessKey={key} window={answer?.data ?? null} />;
}
