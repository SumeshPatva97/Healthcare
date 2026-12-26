import { sendRefundDetails } from "@/app/orders/actions";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { RefundKind } from "./refund-kind";

/** Only one of the two parts is shown, so the form around it needs `noValidate` and the API checks what was typed. */
export function DestinationFields() {
  return (
    <div className="group space-y-5">
      <RefundKind />
      <div className="group-has-[[value=BANK]:checked]:hidden">
        <FormField label="UPI ID" name="destination.upiId" required autoComplete="off" autoCapitalize="none" spellCheck={false} hint="Such as name@bank." />
      </div>
      <div className="hidden space-y-5 group-has-[[value=BANK]:checked]:block">
        <FormField label="Name of the account holder" name="destination.name" required maxLength={120} autoComplete="off" />
        <FormField label="Account number" name="destination.accountNumber" required inputMode="numeric" autoComplete="off" />
        <FormField label="IFSC" name="destination.ifsc" required maxLength={11} autoComplete="off" autoCapitalize="characters" spellCheck={false} />
      </div>
    </div>
  );
}

export const RefundDetailsForm = ({ holder }: { holder: { id: string; key?: string } }) => (
  <ActionForm action={sendRefundDetails.bind(null, holder)} submitLabel="Send details" noValidate><DestinationFields /></ActionForm>
);
