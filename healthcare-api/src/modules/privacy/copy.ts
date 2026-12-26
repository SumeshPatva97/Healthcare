import type { Prisma } from "../../generated/prisma/client.js";
import type { Database } from "../../lib/services.js";
import type { Cell, Sheet } from "../../lib/spreadsheet.js";
import { indiaTimeText } from "../audit/admin-routes.js";
import { money, number, text } from "../reports/builder.js";
import { GST_STATES } from "../settings/settings.js";

const time = (at: Date | null | undefined) => (at ? indiaTimeText(at).slice(0, 16) : null);
const yesNo = (value: boolean) => (value ? "Yes" : "No");
/** BANK_TRANSFER becomes "Bank transfer". */
const words = (code: string) => (code === "COD" ? "Cash on delivery" : code.charAt(0) + code.slice(1).toLowerCase().replaceAll("_", " "));

type Address = { name: string; phone: string; line1: string; line2?: string | null; city: string; stateCode: string; pincode: string };
const oneLine = (address: Address | null | undefined) =>
  address ? [address.name, address.phone, address.line1, address.line2, address.city, `${GST_STATES[address.stateCode as keyof typeof GST_STATES] ?? address.stateCode} ${address.pincode}`].filter(Boolean).join(", ") : null;

const sheet = (title: string, columns: Sheet["columns"], rows: Cell[][]): Sheet => ({ title, columns, rows });

/** A message joins an open lead with the same phone too, so someone else in the family may have written it. */
const sentFrom = (email: string, data: Prisma.JsonValue) => {
  const typed = (data as { email?: string | null } | null)?.email;
  return !typed || typed === email;
};

/**
 * Everything a person gave us or that belongs to them, for a request for a copy (DPDP, A-067).
 * Every sheet names its columns one by one, so a new field in the database never gets into the file by itself.
 * Left out on purpose: notes and names of staff, login and security data, bank details, and the other members of a business.
 */
export async function personalData(db: Database, customerId: bigint): Promise<Sheet[]> {
  const person = await db.customer.findUniqueOrThrow({ where: { id: customerId } });
  const own = { customerId };
  const oldest = { orderBy: { id: "asc" } } as const;
  // As in the deletion: messages sent without logging in are found by email, orders only by account.
  // The address must be confirmed, and a record of another account is never theirs.
  const email = person.emailVerifiedAt ? person.email : null;
  const mine = { OR: [own, ...(email ? [{ customerId: null, email }] : [])] };
  const ofOrder = { order: own } satisfies Prisma.PaymentWhereInput;

  const addresses = await db.customerAddress.findMany({ where: own, ...oldest });
  const consents = await db.consent.findMany({ where: own, ...oldest });
  const memberships = await db.organisationMember.findMany({ where: own, include: { organisation: true }, ...oldest });
  const orders = await db.order.findMany({ where: own, include: { addresses: true, items: oldest }, ...oldest });
  const payments = await db.payment.findMany({ where: ofOrder, include: { order: true }, ...oldest });
  const returns = await db.returnRequest.findMany({ where: ofOrder, include: { order: true, items: { include: { orderItem: true }, ...oldest } }, ...oldest });
  const refunds = await db.refund.findMany({ where: ofOrder, include: { order: true }, ...oldest });
  const quotes = await db.quote.findMany({ where: own, include: { organisation: true, items: { include: { variant: { include: { product: true } } }, ...oldest } }, ...oldest });
  const complaints = await db.grievance.findMany({ where: mine, include: { messages: { where: { internal: false }, ...oldest } }, ...oldest });
  const reviews = await db.productReview.findMany({ where: own, include: { product: true }, ...oldest });
  const wishlist = await db.wishlistItem.findMany({ where: own, include: { product: true }, ...oldest });
  // Without `staffId`: what the person wrote, not what staff typed.
  const leads = await db.lead.findMany({ where: mine, include: { product: true, activities: { where: { staffId: null, type: { in: ["CREATED", "MESSAGE"] }, body: { not: null } }, ...oldest } }, ...oldest });
  const newsletter = email ? await db.newsletterSubscriber.findUnique({ where: { email } }) : null;

  return [
    sheet("Profile", ["Detail", "Value"].map(text), [
      ["Name", person.name],
      ["Email", person.email],
      ["Email confirmed", time(person.emailVerifiedAt) ?? "No"],
      ["Phone", person.phone],
      ["Phone confirmed", yesNo(person.verifiedPhone !== null)],
      ["Account created", time(person.createdAt)],
      ["Last login", time(person.lastLoginAt)],
      ["Newsletter", newsletter ? words(newsletter.status) : "Not signed up"],
      ["Newsletter confirmed", time(newsletter?.confirmedAt)],
    ]),
    sheet("Addresses", ["Name", "Phone", "Address", "Address, second line", "City", "State", "PIN code", "Main address"].map(text),
      addresses.map((row) => [row.name, row.phone, row.line1, row.line2, row.city, GST_STATES[row.stateCode as keyof typeof GST_STATES] ?? row.stateCode, row.pincode, yesNo(row.isDefault)])),
    sheet("Consents", ["Date", "For", "Agreed", "Version of the text", "Given in"].map(text),
      consents.map((row) => [time(row.createdAt), words(row.purpose), yesNo(row.granted), row.version, words(row.source.toUpperCase())])),
    sheet("Businesses", ["Business", "GSTIN", "Your role", "Your membership", "Since"].map(text),
      memberships.map(({ organisation, ...row }) => [organisation.legalName, organisation.gstin, words(row.role), words(row.status), time(row.createdAt)])),
    sheet("Orders",
      [...["Order", "Placed", "Status", "Payment method", "Email", "Phone", "Business", "GSTIN", "Delivery address", "Billing address", "Your note", "Coupon"].map(text), ...["Goods", "Coupon discount", "Delivery", "GST", "Total"].map(money)],
      orders.map((row) => {
        const address = (kind: "SHIPPING" | "BILLING") => oneLine(row.addresses.find((item) => item.kind === kind));
        return [
          row.number, time(row.createdAt), words(row.status), words(row.paymentMethod), row.email, row.phone, row.businessName, row.gstin, address("SHIPPING"), address("BILLING"), row.buyerNote, row.couponCode,
          row.subtotalPaise, row.couponPaise, row.shippingPaise, row.taxPaise, row.totalPaise,
        ];
      })),
    sheet("Products ordered", [...["Order", "Product", "Kind", "SKU"].map(text), number("Quantity"), money("Price"), money("Total with GST")],
      orders.flatMap((order) => order.items.map((row) => [order.number, row.productName, row.variantName, row.sku, row.quantity, row.unitPricePaise, row.totalPaise]))),
    sheet("Payments", [...["Order", "Method", "Status", "Paid"].map(text), money("Amount")],
      payments.map((row) => [row.order.number, words(row.method), words(row.status), time(row.paidAt), row.amountPaise])),
    sheet("Returns", ["Order", "Asked", "Products", "Reason", "What you wrote", "Status", "Our answer"].map(text),
      returns.map((row) => [row.order.number, time(row.createdAt), row.items.map(({ quantity, orderItem }) => `${quantity} x ${orderItem.productName}`).join(", "), words(row.reason), row.details, words(row.status), row.decisionNote])),
    sheet("Refunds", [...["Order", "Started", "Status", "Paid back"].map(text), money("Amount")],
      refunds.map((row) => [row.order.number, time(row.createdAt), words(row.status), time(row.completedAt), row.amountPaise])),
    sheet("Quotes", ["Quote", "Asked", "Business", "Products", "Delivery address", "Your note"].map(text),
      quotes.map((row) => [
        row.number, time(row.createdAt), row.organisation.legalName, row.items.map(({ quantity, variant }) => `${quantity} x ${variant.product.name}, ${variant.name}`).join("; "), oneLine(row.address as Address), row.buyerNote,
      ])),
    sheet("Complaints", ["Complaint", "Sent", "About", "Subject", "Status", "Name", "Email", "Phone"].map(text),
      complaints.map((row) => [row.number, time(row.createdAt), words(row.category), row.subject, words(row.status), row.name, row.email, row.phone])),
    sheet("Complaint messages", ["Complaint", "Sent", "From", "Message"].map(text),
      complaints.flatMap(({ number: complaint, messages }) => messages.map((row) => [complaint, time(row.createdAt), row.staffId === null ? "You" : "Healtheasy", row.body]))),
    sheet("Reviews", [text("Product"), text("Written"), number("Stars"), ...["Name shown", "Title", "Review", "Status"].map(text)],
      reviews.map((row) => [row.product.name, time(row.createdAt), row.rating, row.authorName, row.title, row.body, words(row.status)])),
    sheet("Wishlist", ["Product", "Added"].map(text), wishlist.map((row) => [row.product.name, time(row.createdAt)])),
    sheet("Enquiries", ["Received", "How", "Name", "Email", "Phone", "Company", "Product"].map(text),
      leads.map((row) => [time(row.createdAt), words(row.source), row.name, row.email, row.phone, row.company, row.product?.name ?? null])),
    sheet("Enquiry messages", ["Received", "Message"].map(text),
      leads.flatMap(({ activities }) => activities.map((row) => [time(row.createdAt), sentFrom(person.email, row.data) ? row.body : "Left out, because it was sent with another email address. Ask us if you wrote it."]))),
  ];
}
