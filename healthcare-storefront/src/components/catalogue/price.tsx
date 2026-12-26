import type { StorePrice } from "@/lib/catalogue";
import { formatPaise, formatRate, savedPercent } from "@/lib/money";

type PriceProps = { price: StorePrice; from?: boolean; large?: boolean; /** On a card: in the middle, and the saving is already on the picture. */ card?: boolean };

const taxNote = ({ taxIncluded, taxRateBasisPoints: rate }: StorePrice) => (taxIncluded ? "Includes GST" : rate === null ? "+ GST" : `+ ${formatRate(rate)} GST`);

/** What this person pays. A business price has no GST in it, so it is not compared with the MRP, which does. */
export function Price({ price, from = false, large = false, card = false }: PriceProps) {
  const { pricePaise, mrpPaise, beforeDiscountPaise, taxIncluded } = price;
  const saved = taxIncluded ? savedPercent(mrpPaise, pricePaise) : 0;
  return (
    <div>
      <p className={`flex flex-wrap items-baseline gap-x-2 ${card ? "justify-center" : ""}`}>
        <span className={`font-extrabold ${large ? "text-3xl" : card ? "text-xl sm:text-2xl" : "text-lg"} ${saved > 0 ? "text-danger" : ""}`}>{from && <span className="text-sm font-semibold text-ink">From </span>}{formatPaise(pricePaise)}</span>
        {taxIncluded && mrpPaise > pricePaise && <span className="text-sm text-muted">MRP <s>{formatPaise(mrpPaise)}</s></span>}
        {!taxIncluded && beforeDiscountPaise > pricePaise && <span className="text-sm text-muted">Usually <s>{formatPaise(beforeDiscountPaise)}</s></span>}
        {saved > 0 && !card && <span className="text-sm font-semibold text-success">{large ? `You save ${formatPaise(mrpPaise - pricePaise)} (${saved}%)` : `${saved}% off`}</span>}
      </p>
      <p className="text-sm text-muted">{taxNote(price)}{large && !taxIncluded && `. MRP ${formatPaise(mrpPaise)}, including taxes.`}</p>
    </div>
  );
}
