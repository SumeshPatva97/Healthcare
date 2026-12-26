import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { OrderDetails } from "@/components/orders/order-details";
import { findOrder, loadReturns } from "@/lib/order-data";
import { orderPath } from "@/lib/orders";

export const metadata: Metadata = { title: "Your order" };

/** A guest's order, opened with the key from their link. */
export default async function GuestOrderPage({ params, searchParams }: PageProps<"/orders/[id]">) {
  const [{ id }, { key }] = await Promise.all([params, searchParams]);
  if (typeof key !== "string") redirect(orderPath(id));
  const order = await findOrder(id, key);
  return <div className="mx-auto max-w-2xl"><OrderDetails order={order} returns={await loadReturns(order, key)} accessKey={key} /></div>;
}
