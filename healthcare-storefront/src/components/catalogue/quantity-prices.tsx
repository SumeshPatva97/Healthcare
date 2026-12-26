import { usefulBreaks, type StorePrice } from "@/lib/catalogue";
import { formatPaise } from "@/lib/money";

/** Lower prices for larger orders, and how small an order may be. */
export function QuantityPrices({ price }: { price: StorePrice }) {
  const rows = usefulBreaks(price);
  const { minQuantity, multiple } = price;
  return (
    <>
      {(minQuantity > 1 || multiple > 1) && (
        <p>{minQuantity > 1 && `Smallest order: ${minQuantity} units. `}{multiple > 1 && `Sold in multiples of ${multiple}.`}</p>
      )}
      {rows.length > 1 && (
        <table className="w-full max-w-xs text-left">
          <caption className="pb-1 text-left font-semibold">Price by quantity</caption>
          <thead><tr className="border-b border-control"><th scope="col" className="py-2">Units</th><th scope="col" className="py-2 text-right">Price each</th></tr></thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.minQuantity} className="border-b border-line"><td className="py-2">{row.minQuantity} or more</td><td className="py-2 text-right font-semibold">{formatPaise(row.pricePaise)}</td></tr>
            ))}
          </tbody>
        </table>
      )}
    </>
  );
}
