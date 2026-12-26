import type { Metadata } from "next";
import { Address } from "@/components/address";
import { NoDocument } from "@/components/no-document";
import { api, load } from "@/lib/api/server";
import { formatDate } from "@/lib/labels";

export const metadata: Metadata = { title: "Packing slip" };

const cell = "border border-black px-2 py-1.5 text-left align-top";

/** Goes into the parcel, so it shows no prices. */
export default async function PackingSlipPage({ params }: PageProps<"/orders/[id]/packing-slip">) {
  const order = await load(api.GET("/v1/admin/orders/{id}", { params: { path: { id: (await params).id } } }));
  if (!order) return <NoDocument />;
  return (
    <article className="space-y-6">
      <h1 className="text-2xl font-bold">Packing slip {order.number}</h1>
      <div className="grid gap-6 sm:grid-cols-2 print:grid-cols-2">
        <div><h2 className="text-sm">Deliver to</h2><Address {...order.shipping} /></div>
        <p>Order placed on {formatDate(order.createdAt)}{order.businessName && <><br />{order.businessName}</>}{order.buyerNote && <><br />Note from the buyer: {order.buyerNote}</>}</p>
      </div>
      <div role="region" aria-label="Items to pack" tabIndex={0} className="overflow-x-auto print:overflow-visible">
        <table className="w-full border-collapse">
          <caption className="sr-only">Items to pack</caption>
          <thead><tr>{["Item", "SKU", "Units", "Batch and expiry", "Packed"].map((name) => <th key={name} scope="col" className={cell}>{name}</th>)}</tr></thead>
          <tbody>
            {order.items.map((item) => (
              <tr key={item.id} className="break-inside-avoid">
                <td className={cell}>{item.product.name}, {item.name}</td>
                <td className={cell}>{item.sku}</td>
                <td className={cell}>{item.quantity}</td>
                <td className={cell}>{order.picking.filter(({ itemId }) => itemId === item.id).map((row) => <div key={row.batchNumber}>{row.quantity} of {row.batchNumber}, expires {formatDate(row.expiresOn)}</div>)}</td>
                <td className={cell} />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </article>
  );
}
