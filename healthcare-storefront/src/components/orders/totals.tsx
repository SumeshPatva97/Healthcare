import { formatPaise } from "@/lib/money";

type TotalsProps = {
  totals: { taxIncluded: boolean; subtotalPaise: number; couponPaise: number; shippingPaise: number; taxPaise: number; totalPaise: number };
  couponCode?: string | null;
};

/** Retail prices already include GST. For a business it is added at the end. */
export function Totals({ totals, couponCode }: TotalsProps) {
  const { taxIncluded, subtotalPaise, couponPaise, shippingPaise, taxPaise, totalPaise } = totals;
  const without = taxIncluded ? "" : " (without GST)";
  const rows: [string, string][] = [
    [`Products${without}`, formatPaise(subtotalPaise)],
    ...(couponPaise > 0 ? [[`Coupon${couponCode ? ` ${couponCode}` : ""}`, `-${formatPaise(couponPaise)}`] as [string, string]] : []),
    [shippingPaise > 0 ? `Delivery${without}` : "Delivery", shippingPaise > 0 ? formatPaise(shippingPaise) : "Free"],
    ...(taxIncluded ? [] : [["GST", formatPaise(taxPaise)] as [string, string]]),
  ];
  return (
    <div>
      <dl className="space-y-2">
        {rows.map(([name, amount]) => <div key={name} className="flex justify-between gap-4"><dt className="text-muted">{name}</dt><dd className="font-semibold">{amount}</dd></div>)}
        <div className="flex justify-between gap-4 border-t border-line pt-2 text-lg font-extrabold"><dt>Total</dt><dd>{formatPaise(totalPaise)}</dd></div>
      </dl>
      {taxIncluded && <p className="mt-1 text-sm text-muted">Includes {formatPaise(taxPaise)} GST.</p>}
    </div>
  );
}
