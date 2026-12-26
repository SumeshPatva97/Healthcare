import type { Metadata } from "next";
import Link from "next/link";
import { PageLinks } from "@/components/catalogue/page-links";
import { TextLink } from "@/components/text-link";
import { Badge } from "@/components/ui/badge";
import { api, load } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";
import { QUOTE_STATUS } from "./status";

export const metadata: Metadata = { title: "Your quotes" };

const PAGE_SIZE = 20;

export default async function QuotesPage({ searchParams }: PageProps<"/account/quotes">) {
  const wanted = Number((await searchParams).page);
  const page = Number.isInteger(wanted) && wanted > 0 ? Math.min(wanted, 10_000) : 1;
  const quotes = await load(api.GET("/v1/store/quotes", { params: { query: { page, pageSize: PAGE_SIZE } } }));
  return (
    <>
      <h1 className="text-3xl font-extrabold">Your quotes</h1>
      {!quotes && <p className="text-muted">Quotes are for approved business accounts. <TextLink href="/account/business">See your business account</TextLink></p>}
      {quotes?.meta.total === 0 && <p className="text-muted">There are no quotes yet. For a large order, ask for a quote at checkout.</p>}
      {quotes && (
        <>
          <ul className="space-y-4">
            {quotes.data.map(({ id, number, status, productCount, createdAt, validUntil }) => (
              <li key={id} className="relative space-y-1 rounded-2xl border border-line bg-surface p-5 hover:border-control">
                <p className="flex flex-wrap items-center justify-between gap-2"><Link href={`/account/quotes/${id}`} className="font-bold after:absolute after:inset-0 after:rounded-2xl">{number}</Link><Badge tone={QUOTE_STATUS[status].tone}>{QUOTE_STATUS[status].label}</Badge></p>
                <p>{productCount} {productCount === 1 ? "product" : "products"}</p>
                <p className="text-muted">Asked on {formatDate(createdAt)}{status === "SENT" && validUntil && `, accept until ${formatDate(validUntil)}`}</p>
              </li>
            ))}
          </ul>
          <PageLinks page={page} last={Math.ceil(quotes.meta.total / PAGE_SIZE)} hrefFor={(number) => `/account/quotes?page=${number}`} />
        </>
      )}
    </>
  );
}
