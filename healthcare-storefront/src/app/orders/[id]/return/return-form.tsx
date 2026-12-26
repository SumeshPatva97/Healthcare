import { DestinationFields } from "@/components/orders/refund-details";
import { Panel } from "@/components/panel";
import { TextLink } from "@/components/text-link";
import { ActionForm, FormField, FormSelect, FormTextArea } from "@/components/ui/action-form";
import { formatDate } from "@/lib/labels";
import { orderPath, type StoreOrder, type StoreReturn } from "@/lib/orders";
import { sendReturn } from "./actions";
import { ItemsProblem } from "./items-problem";
import { PhotoField } from "./photo-field";

const REASONS: Record<StoreReturn["reason"], string> = {
  DAMAGED: "It arrived damaged",
  WRONG_ITEM: "It is not what I ordered",
  DEFECTIVE: "It does not work, or the quality is poor",
  EXPIRED: "It is past its expiry date",
};

/** Units of each product that are not in another return yet. */
function returnableItems({ items }: StoreOrder, returns: StoreReturn[]) {
  const used = returns.filter(({ status }) => status !== "REJECTED").flatMap((row) => row.items);
  return items
    .map((item) => ({ ...item, left: item.quantity - used.filter(({ itemId }) => itemId === item.id).reduce((sum, { quantity }) => sum + quantity, 0) }))
    .filter(({ left }) => left > 0);
}

/** For customers, and for guests who opened the order with the key from their link. */
export function ReturnForm({ order, returns, accessKey }: { order: StoreOrder; returns: StoreReturn[]; accessKey?: string }) {
  const holder = { id: order.id, key: accessKey };
  const items = returnableItems(order, returns);
  const onlyOne = items.length === 1 && items[0]!.left === 1;
  const back = <p><TextLink href={orderPath(order.id, accessKey)}>Back to order {order.number}</TextLink></p>;
  if (!order.can.return || !items.length) {
    return (
      <div className="space-y-4">
        <h1 className="text-3xl font-extrabold">Return products</h1>
        <p>{order.can.return ? "You have already asked to return everything in this order." : "This order cannot be returned. Returns are possible for a limited number of days after delivery."}</p>
        {back}
      </div>
    );
  }
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <h1 className="text-3xl font-extrabold">Return products</h1>
        <p>You can return products that arrived damaged, wrong, defective or expired{order.returnUntil && `, until ${formatDate(order.returnUntil)}`}. We check your request and write to you. Keep the products and their packaging until then.</p>
        {back}
      </div>
      <ActionForm action={sendReturn.bind(null, holder)} submitLabel="Send return request" className="space-y-6" noValidate>
        <Panel title="What do you want to return?">
          <div className="space-y-5">
            {items.map(({ id, product, name, left }) => (
              <FormField key={id} label={`${product.name}, ${name}`} name={`quantity.${id}`} type="number" inputMode="numeric" min={0} max={left} required defaultValue={onlyOne ? 1 : 0} hint={`Units, up to ${left}`} />
            ))}
            <ItemsProblem />
          </div>
        </Panel>
        <Panel title="What is wrong?">
          <div className="space-y-5">
            <FormSelect label="Reason" name="reason" required defaultValue="" options={[{ value: "", label: "Choose a reason" }, ...Object.entries(REASONS).map(([value, label]) => ({ value, label }))]} />
            <FormTextArea label="Tell us more" name="details" required maxLength={2000} />
            <PhotoField holder={holder} />
          </div>
        </Panel>
        {order.paymentMethod !== "ONLINE" && <Panel title="Where should we send your refund?" intro="We use these details only for this refund."><DestinationFields /></Panel>}
      </ActionForm>
    </div>
  );
}
