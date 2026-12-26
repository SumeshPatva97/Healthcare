import type { Services } from "../../lib/services.js";
import { accessKey } from "../orders/holder.js";
import { readSetting } from "../settings/settings.js";
import type { SavedData } from "./notify.js";
import type { TemplateKey, Values } from "./templates.js";

const rupees = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", trailingZeroDisplay: "stripIfInteger" });
const money = (paise: number) => rupees.format(paise / 100);
const dates = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" });
const date = (value: Date | null) => (value ? dates.format(value) : "");

type Reader = Pick<Services, "db" | "keys" | "config">;

/**
 * Reads what a message says at the moment it is sent, so it is never out of date.
 * Returns null when the record is gone or the message no longer fits.
 */
export async function readValues(services: Reader, template: TemplateKey, { extra, ...data }: SavedData): Promise<Values | null> {
  let values: Values | null;
  if ("order" in data) values = await orderValues(services, template, data);
  else if ("quote" in data) values = await quoteValues(services, template, data);
  else if ("grievance" in data) values = await grievanceValues(services, template, data);
  else if ("lead" in data) values = await leadValues(services, template, data);
  else if ("business" in data) values = await businessValues(services, data);
  else values = await privacyValues(services, data);
  return values && { ...values, ...extra };
}

async function orderValues({ db, keys, config }: Reader, template: TemplateKey, { order: id, key }: { order: string; key?: string }): Promise<Values | null> {
  const order = await db.order.findUnique({
    where: { publicId: id },
    include: { customer: true, addresses: true, shipments: { orderBy: { id: "desc" }, take: 1 } },
  });
  if (!order) return null;
  const [group] = template.split(".");
  const staffLink = `${config.adminOrigin}/orders/${id}`;
  const values: Values = {
    number: order.number,
    name: order.customer?.name ?? order.addresses[0]?.name ?? "",
    total: money(order.totalPaise),
    link: group === "staff" ? staffLink : order.customerId ? `${config.storefrontOrigin}/account/orders/${id}` : `${config.storefrontOrigin}/orders/${id}?key=${accessKey(keys, "order", id)}`,
    reason: (template === "staff.attention" ? order.attention : order.cancelReason) ?? "",
  };
  const [shipment] = order.shipments;
  if (shipment) Object.assign(values, { courier: shipment.courierName, tracking: [shipment.trackingNumber, shipment.trackingUrl].filter(Boolean).join("\n") });

  // `key` starts with the public ID of the refund, return or bank transfer that the message tells about.
  const recordId = key?.slice(0, 36);
  if (template === "order.awaiting_transfer") {
    // Nobody should send money for an order that is paid or closed by now.
    if (order.status !== "PENDING") return null;
    const { bankAccountName, bankAccountNumber, bankIfsc, bankName } = await readSetting(db, "business");
    values.bankDetails = [`Account name: ${bankAccountName}`, `Account number: ${bankAccountNumber}`, `IFSC: ${bankIfsc}`, `Bank: ${bankName}`].join("\n");
    values.payBy = date(order.reservedUntil);
  } else if (template === "order.transfer_rejected") {
    values.reason = (await db.bankTransfer.findFirst({ where: { orderId: order.id, status: "REJECTED", ...(recordId && { publicId: recordId }) }, orderBy: { id: "desc" } }))?.note ?? "";
  } else if (template === "order.delivered") {
    values.returnDays = String((await readSetting(db, "checkout")).returnDays);
  } else if (group === "refund") {
    // A refund that the bank sent back is announced under the provider's event, so the one still waiting for details is meant.
    const refund =
      (recordId && (await db.refund.findFirst({ where: { orderId: order.id, publicId: recordId } }))) ||
      (await db.refund.findFirst({ where: { orderId: order.id, status: "APPROVED", method: "MANUAL", destinationEncrypted: null }, orderBy: { id: "desc" } }));
    if (!refund) return null;
    values.amount = money(refund.amountPaise);
  } else if (group === "return" || template === "staff.new_return") {
    const request = await db.returnRequest.findFirst({ where: { orderId: order.id, ...(recordId && { publicId: recordId }) }, orderBy: { id: "desc" } });
    if (!request) return null;
    values.reason = request.decisionNote ?? "";
    if (group === "staff") values.link = `${config.adminOrigin}/returns/${request.publicId}`;
  }
  return values;
}

async function quoteValues({ db, config }: Reader, template: TemplateKey, { quote: id }: { quote: string }): Promise<Values | null> {
  const quote = await db.quote.findUnique({ where: { publicId: id }, include: { customer: true, organisation: true } });
  if (!quote) return null;
  const staff = template.startsWith("staff.");
  return {
    number: quote.number,
    name: staff ? quote.organisation.legalName : quote.customer.name,
    link: staff ? `${config.adminOrigin}/quotes/${id}` : `${config.storefrontOrigin}/account/quotes/${id}`,
    reason: quote.staffNote ?? "",
    validUntil: date(quote.validUntil),
  };
}

async function grievanceValues({ db, keys, config }: Reader, template: TemplateKey, { grievance: id }: { grievance: string }): Promise<Values | null> {
  const row = await db.grievance.findUnique({ where: { publicId: id } });
  if (!row) return null;
  const store = row.customerId ? `${config.storefrontOrigin}/account/complaints/${id}` : `${config.storefrontOrigin}/complaints/${id}?key=${accessKey(keys, "grievance", id)}`;
  return { number: row.number, link: template.startsWith("staff.") ? `${config.adminOrigin}/complaints/${id}` : store, resolveBy: date(row.resolveBy) };
}

async function leadValues({ db, config }: Reader, template: TemplateKey, { lead: id, key }: { lead: string; key?: string }): Promise<Values | null> {
  const lead = await db.lead.findUnique({ where: { publicId: id } });
  if (!lead) return null;
  // `key` is the time the reminder was set for. It no longer fits when someone has dealt with it or moved it.
  if (template === "staff.lead_reminder" && lead.followUpAt?.toISOString() !== key) return null;
  return { name: lead.name, link: `${config.adminOrigin}/leads/${id}`, reason: lead.followUpNote ?? "" };
}

/** `key` is the decision that the message tells about. */
async function businessValues({ db, config }: Reader, { business: id, key }: { business: string; key?: string }): Promise<Values | null> {
  const review = await db.organisationReview.findFirst({ where: { id: BigInt(key ?? 0), organisation: { publicId: id } }, include: { organisation: true } });
  return review && { name: review.organisation.legalName, reason: review.note ?? "None", link: `${config.storefrontOrigin}/account/business` };
}

async function privacyValues({ db }: Reader, { privacyRequest: id }: { privacyRequest: string }): Promise<Values | null> {
  const request = await db.dataRequest.findUnique({ where: { publicId: id } });
  return request && { reason: request.resolution ?? "" };
}
