import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { findOrder, keyFrom, loadReturns } from "@/lib/order-data";
import { returnPath } from "@/lib/orders";
import { ReturnForm } from "./return-form";

export const metadata: Metadata = { title: "Return products" };

export default async function GuestReturnPage({ params, searchParams }: PageProps<"/orders/[id]/return">) {
  const [{ id }, query] = await Promise.all([params, searchParams]);
  const key = keyFrom(query.key);
  if (!key) redirect(returnPath(id));
  const order = await findOrder(id, key);
  return <div className="mx-auto max-w-2xl"><ReturnForm order={order} returns={await loadReturns(order, key)} accessKey={key} /></div>;
}
