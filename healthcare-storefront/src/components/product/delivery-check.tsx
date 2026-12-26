import { checkDelivery } from "@/app/delivery/actions";
import { ActionForm, FormField } from "@/components/ui/action-form";

/** Tells the visitor whether we deliver to their PIN code. */
export function DeliveryCheck() {
  return (
    <ActionForm action={checkDelivery} submitLabel="Check delivery" variant="secondary" className="flex flex-wrap items-end gap-3 [&>[role=status]]:order-last [&>[role=status]]:basis-full">
      <FormField label="Delivery PIN code" name="pincode" required inputMode="numeric" autoComplete="postal-code" pattern="[1-9][0-9]{5}" title="6 digits" maxLength={6} />
    </ActionForm>
  );
}
