import type { Metadata } from "next";
import { OrderDetails } from "@/components/orders/order-details";
import { api } from "@/lib/api/server";
import { findOrder, loadReturns } from "@/lib/order-data";
import { required } from "../../require";

export const metadata: Metadata = { title: "Your order" };

export default async function CustomerOrderPage({ params }: PageProps<"/account/orders/[id]">) {
  // Someone who is logged out is sent to log in. The order itself would only say "not found".
  await required(api.GET("/v1/store/account"));
  const order = await findOrder((await params).id);
  return <OrderDetails order={order} returns={await loadReturns(order)} />;
}
