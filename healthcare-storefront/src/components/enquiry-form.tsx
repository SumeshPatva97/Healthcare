import { sendEnquiry } from "@/app/enquiries/actions";
import { TextLink } from "./text-link";
import { ActionForm, FormField, FormTextArea } from "./ui/action-form";

type EnquiryFormProps = { kind: "CONTACT" | "FEEDBACK" } | { kind: "PRODUCT"; productId: string };

export function EnquiryForm(props: EnquiryFormProps) {
  return (
    <ActionForm action={sendEnquiry} submitLabel="Send message">
      <input type="hidden" name="kind" value={props.kind} />
      {props.kind === "PRODUCT" && <input type="hidden" name="productId" value={props.productId} />}
      {/* Hidden from people. Programs that fill in every box give themselves away here. */}
      <div className="hidden" aria-hidden="true">
        <input name="website" tabIndex={-1} autoComplete="off" aria-label="Leave this empty" />
      </div>
      <FormField label="Your name" name="name" required maxLength={120} autoComplete="name" />
      <FormField label="Email" name="email" type="email" required autoComplete="email" />
      <FormField label="Mobile number" name="phone" type="tel" autoComplete="tel" />
      <FormTextArea label={props.kind === "FEEDBACK" ? "Your feedback" : "Your question"} name="message" required rows={5} maxLength={3000} />
      <p className="text-sm text-muted">We use these details only to answer you. See our <TextLink href="/policies/privacy-policy">privacy policy</TextLink>.</p>
    </ActionForm>
  );
}
