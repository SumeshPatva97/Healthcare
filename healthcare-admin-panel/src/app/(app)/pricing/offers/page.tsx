import type { Metadata } from "next";
import { ActionForm, FormField, FormSelect } from "@/components/ui/action-form";
import { Badge } from "@/components/ui/badge";
import { NoAccess, PageTitle, Panel, Reveal } from "@/components/ui/page-parts";
import { api, load } from "@/lib/api/server";
import { categoryOptions } from "@/lib/categories";
import { formatDateTime, formatPaise, formatRate, paiseText, timeText } from "@/lib/labels";
import { requireSession } from "@/lib/session";
import { deleteDiscount, saveCoupon, saveDiscount } from "../actions";
import { PricingTabs } from "../tabs";

export const metadata: Metadata = { title: "Discounts and coupons" };

type Offer = { kind: "PERCENT" | "AMOUNT"; value: number; audience: "ALL" | "RETAIL" | "BUSINESS"; startsAt: string; endsAt: string | null };
const AUDIENCE = { ALL: "Everyone", RETAIL: "Retail customers", BUSINESS: "Business customers" };
const summary = "cursor-pointer rounded-xl font-semibold";
const item = "rounded-xl border border-line p-4";
const saving = ({ kind, value }: Offer) => (kind === "PERCENT" ? `${formatRate(value)} off` : `${formatPaise(value)} off`);
const period = ({ startsAt, endsAt }: Offer) => `${formatDateTime(startsAt)} to ${endsAt ? formatDateTime(endsAt) : "further notice"}`;

function OfferState({ offer, now }: { offer: Offer; now: number }) {
  if (offer.endsAt && Date.parse(offer.endsAt) <= now) return <Badge>Ended</Badge>;
  return Date.parse(offer.startsAt) > now ? <Badge tone="warning">Not started</Badge> : <Badge tone="success">Running</Badge>;
}

function OfferFields({ offer }: { offer?: Offer }) {
  return (
    <>
      <FormSelect label="Type" name="kind" required defaultValue={offer?.kind ?? "PERCENT"} options={[{ value: "PERCENT", label: "Percent" }, { value: "AMOUNT", label: "Rupees" }]} />
      <FormField label="How much, in % or rupees" name="value" inputMode="decimal" required defaultValue={offer && (offer.kind === "PERCENT" ? offer.value / 100 : paiseText(offer.value))} />
      <FormSelect label="For" name="audience" required defaultValue={offer?.audience ?? "ALL"} options={Object.entries(AUDIENCE).map(([value, label]) => ({ value, label }))} />
      <FormField label="Starts" name="startsAt" type="datetime-local" required defaultValue={timeText(offer?.startsAt)} />
      <FormField label="Ends" name="endsAt" type="datetime-local" defaultValue={timeText(offer?.endsAt)} />
    </>
  );
}

export default async function OffersPage() {
  const session = await requireSession();
  const can = (permission: string) => session.permissions.includes(permission);
  const all = { params: { query: { pageSize: 100 } } };
  const [discounts, coupons] = await Promise.all([load(api.GET("/v1/admin/discounts", all)), load(api.GET("/v1/admin/coupons", all))]);
  if (!discounts || !coupons) return <NoAccess />;
  const [brands, categories, products] = can("products:read")
    ? await Promise.all([load(api.GET("/v1/admin/brands")), load(api.GET("/v1/admin/categories")), load(api.GET("/v1/admin/products", all))])
    : [null, null, null];
  const targets = [
    { value: "", label: "Every product" },
    ...(brands?.data ?? []).map(({ id, name }) => ({ value: `BRAND:${id}`, label: `Brand: ${name}` })),
    ...categoryOptions(categories?.data ?? []).map(({ value, label }) => ({ value: `CATEGORY:${value}`, label: `Category: ${label}` })),
    ...(products?.data ?? []).map(({ id, name }) => ({ value: `PRODUCT:${id}`, label: `Product: ${name}` })),
  ];
  // eslint-disable-next-line react-hooks/purity -- rendered on the server for each request
  const now = Date.now();

  const discountForm = (row?: (typeof discounts.data)[number]) => {
    const current = row?.target && { value: `${row.target.type}:${row.target.id}`, label: row.target.name };
    return (
      <ActionForm action={saveDiscount} submitLabel={row ? "Save discount" : "Add discount"} variant="secondary" className="space-y-4 pt-4">
        {row && <input type="hidden" name="id" value={row.id} />}
        <div className="grid gap-4 sm:grid-cols-3">
          <FormField label="Name, for staff" name="name" required maxLength={120} defaultValue={row?.name} />
          <OfferFields offer={row} />
          <FormSelect label="On" name="target" defaultValue={current?.value ?? ""} options={current && !targets.some(({ value }) => value === current.value) ? [current, ...targets] : targets} />
        </div>
      </ActionForm>
    );
  };
  const couponForm = (row?: (typeof coupons.data)[number]) => (
    <ActionForm action={saveCoupon} submitLabel={row ? "Save coupon" : "Add coupon"} variant="secondary" className="space-y-4 pt-4">
      {row && <input type="hidden" name="id" value={row.id} />}
      <div className="grid gap-4 sm:grid-cols-3">
        <FormField label="Coupon code" name="couponCode" required maxLength={40} defaultValue={row?.code} />
        <OfferFields offer={row} />
        <FormField label="Smallest order, in rupees" name="minOrderPaise" inputMode="decimal" defaultValue={row?.minOrderPaise ? paiseText(row.minOrderPaise) : ""} />
        <FormField label="Largest saving, in rupees" name="maxDiscountPaise" inputMode="decimal" defaultValue={paiseText(row?.maxDiscountPaise)} />
        <FormField label="Total uses" name="usageLimit" type="number" min={1} defaultValue={row?.usageLimit ?? ""} hint="Empty means no limit" />
        <FormField label="Uses for each customer" name="perCustomerLimit" type="number" min={1} defaultValue={row?.perCustomerLimit ?? ""} hint="Empty means no limit" />
      </div>
    </ActionForm>
  );

  return (
    <div className="max-w-5xl space-y-6">
      <PageTitle>Discounts and coupons</PageTitle>
      <PricingTabs current="/pricing/offers" />
      <Panel title="Discounts">
        <p className="text-muted">Prices drop by themselves while a discount runs. If several fit, the customer gets the best one.</p>
        <ul className="space-y-3">
          {discounts.data.map((row) => (
            <li key={row.id} className={item}>
              <p className="flex flex-wrap items-center gap-3"><strong>{row.name}</strong> {saving(row)} {row.target ? row.target.name : "every product"} <OfferState offer={row} now={now} /></p>
              <p className="text-sm text-muted">{AUDIENCE[row.audience]}, {period(row)}</p>
              {can("pricing:update") && <details className="mt-2"><summary className={summary}>Change</summary>{discountForm(row)}</details>}
              {can("pricing:delete") && <div className="mt-3"><Reveal title="Delete this discount"><ActionForm action={deleteDiscount} submitLabel="Delete" variant="danger"><input type="hidden" name="id" value={row.id} /></ActionForm></Reveal></div>}
            </li>
          ))}
        </ul>
        {can("pricing:create") && <details open={discounts.data.length === 0}><summary className={summary}>Add a discount</summary>{discountForm()}</details>}
      </Panel>
      <Panel title="Coupons">
        <ul className="space-y-3">
          {coupons.data.map((row) => (
            <li key={row.id} className={item}>
              <p className="flex flex-wrap items-center gap-3"><strong className="font-mono">{row.code}</strong> {saving(row)} <OfferState offer={row} now={now} /> <span className="text-muted">Used {row.usedCount}{row.usageLimit ? ` of ${row.usageLimit}` : ""} times</span></p>
              <p className="text-sm text-muted">{AUDIENCE[row.audience]}, {period(row)}</p>
              {can("pricing:update") && <details className="mt-2"><summary className={summary}>Change</summary>{couponForm(row)}</details>}
            </li>
          ))}
        </ul>
        {can("pricing:create") && <details open={coupons.data.length === 0}><summary className={summary}>Add a coupon</summary>{couponForm()}</details>}
      </Panel>
    </div>
  );
}
