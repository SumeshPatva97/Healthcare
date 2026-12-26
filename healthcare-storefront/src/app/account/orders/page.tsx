import type { Metadata } from "next";
import Link from "next/link";
import { PageLinks } from "@/components/catalogue/page-links";
import { TextLink } from "@/components/text-link";
import { Badge } from "@/components/ui/badge";
import { api } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";
import { formatPaise } from "@/lib/money";
import { orderPath, orderState } from "@/lib/orders";
import { required } from "../require";

export const metadata: Metadata = { title: "Your orders" };

const PAGE_SIZE = 20;

export default async function OrdersPage({ searchParams }: PageProps<"/account/orders">) {
  const wanted = Number((await searchParams).page);
  const page = Number.isInteger(wanted) && wanted > 0 ? Math.min(wanted, 10_000) : 1;
  const { data, meta } = await required(api.GET("/v1/store/orders", { params: { query: { page, pageSize: PAGE_SIZE } } }));
  return (
    <>
      <h1 className="text-3xl font-extrabold">Your orders</h1>
      {meta.total === 0 && <p className="text-muted">You have not ordered anything yet. <TextLink href="/products">See all products</TextLink></p>}
      <ul className="space-y-4">
        {data.map((order) => {
          const { label, tone } = orderState(order);
          const more = order.units - 1;
          return (
            <li key={order.id} className="relative space-y-1 rounded-2xl border border-line bg-surface p-5 hover:border-control">
              <p className="flex flex-wrap items-center justify-between gap-2"><Link href={orderPath(order.id)} className="font-bold after:absolute after:inset-0 after:rounded-2xl">{order.number}</Link><Badge tone={tone}>{label}</Badge></p>
              <p className="break-words">{order.firstItem}{more > 0 && ` and ${more} more ${more === 1 ? "unit" : "units"}`}</p>
              <p className="text-muted">{formatDate(order.createdAt)}, {formatPaise(order.totalPaise)}</p>
            </li>
          );
        })}
      </ul>
      <PageLinks page={page} last={Math.ceil(meta.total / PAGE_SIZE)} hrefFor={(number) => `/account/orders?page=${number}`} />
    </>
  );
}
