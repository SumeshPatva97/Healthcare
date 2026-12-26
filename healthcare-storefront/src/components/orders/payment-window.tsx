import { payForTest } from "@/app/orders/actions";
import { LinkButton } from "@/components/link-button";
import { TextLink } from "@/components/text-link";
import { ActionForm } from "@/components/ui/action-form";
import { formatPaise } from "@/lib/money";
import { orderPath, type StoreOrder } from "@/lib/orders";

type PaymentWindowProps = { order: Pick<StoreOrder, "id" | "number" | "totalPaise">; accessKey?: string; window: { provider: string; providerOrderId: string } | null };

export function PaymentWindow({ order: { id, number, totalPaise }, accessKey, window }: PaymentWindowProps) {
  const back = orderPath(id, accessKey);
  const box = "mx-auto max-w-md space-y-5 rounded-2xl border border-line bg-surface p-5 sm:p-7";
  // The payment window of the real provider comes with its account.
  if (window?.provider !== "local") {
    return (
      <div className={box}>
        <h1 className="text-2xl font-extrabold">Online payment is not available right now</h1>
        <p>Order {number} is saved and nothing has been paid. Please try again in a few minutes.</p>
        <p><TextLink href={back}>Back to your order</TextLink></p>
      </div>
    );
  }
  return (
    <div className={box}>
      <h1 className="text-2xl font-extrabold">Test payment</h1>
      <p className="font-semibold text-warning">No money is taken.</p>
      <p>Order {number}: <strong>{formatPaise(totalPaise)}</strong></p>
      <div className="flex flex-wrap items-end gap-3">
        <ActionForm action={payForTest.bind(null, { id, key: accessKey }, window.providerOrderId)} submitLabel="Pay" className="space-y-2" />
        <LinkButton href={back} variant="secondary">Do not pay</LinkButton>
      </div>
    </div>
  );
}
