import type { Metadata } from "next";
import { ReturnForm } from "@/app/orders/[id]/return/return-form";
import { api } from "@/lib/api/server";
import { findOrder, loadReturns } from "@/lib/order-data";
import { required } from "../../../require";

export const metadata: Metadata = { title: "Return products" };

export default async function CustomerReturnPage({ params }: PageProps<"/account/orders/[id]/return">) {
  // Someone who is logged out is sent to log in. The order itself would only say "not found".
  await required(api.GET("/v1/store/account"));
  const order = await findOrder((await params).id);
  return <ReturnForm order={order} returns={await loadReturns(order)} />;
}
