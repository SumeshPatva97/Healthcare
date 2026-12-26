import { EnquiryForm } from "@/components/enquiry-form";

/** A question about one product, sent to staff. Closed until someone wants it. */
export function ProductEnquiry({ productId, productName }: { productId: string; productName: string }) {
  return (
    <details className="rounded-2xl border border-line bg-surface p-5">
      <summary className="cursor-pointer font-semibold">Ask a question about {productName}</summary>
      <p className="mt-3 mb-5 text-muted">Please do not send medical details. For advice about your health, ask a doctor.</p>
      <EnquiryForm kind="PRODUCT" productId={productId} />
    </details>
  );
}
