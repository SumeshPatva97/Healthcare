import type { Prisma } from "../../generated/prisma/client.js";
import { indiaDate, toDay } from "../../lib/dates.js";
import type { Database } from "../../lib/services.js";
import type { Cell, ColumnType, Sheet } from "../../lib/spreadsheet.js";
import type { Permission } from "../access/catalogue.js";
import { assignedScope, can, type StaffPrincipal } from "../access/staff-principal.js";
import { COLUMNS, type Column as ImportColumn } from "../catalogue/import-file.js";
import { visibleTo } from "../customers/admin-routes.js";
import { statusOf } from "../quotes/quotes.js";
import { GST_STATES } from "../settings/settings.js";
import { MAX_ROWS } from "./files.js";

type Load = { db: Database; staff: StaffPrincipal; created: { createdAt: { gte: Date; lt: Date } } };
type Column<Row> = [label: string, type: ColumnType, value: (row: Row) => Cell];
type Definition<Row> = {
  list: string;
  title: string;
  permission: Permission;
  /** Lists of what exists now have no period. */
  dated: boolean;
  load: (input: Load) => Promise<Row[]>;
  columns: Column<Row>[];
};

const defineExport = <Row>({ load, columns, ...rest }: Definition<Row>) => ({
  ...rest,
  sheet: async (input: Load): Promise<Sheet> => ({
    title: rest.title,
    columns: columns.map(([label, type]) => ({ label, type })),
    rows: (await load(input)).map((row) => columns.map(([, , value]) => value(row))),
  }),
});

/** One row more than allowed, so `sendFile` notices a list that is too long. */
const take = MAX_ROWS + 1;
const newest = { orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }], take };
const name = { select: { name: true } } as const;

const indiaDay = (moment: Date | null | undefined) => (moment ? toDay(indiaDate(moment)) : null);
const yesNo = (value: boolean | null | undefined) => (value === null || value === undefined ? null : value ? "Yes" : "No");
/** BANK_TRANSFER becomes "Bank transfer". */
const words = (code: string) => (code === "COD" ? "Cash on delivery" : code.charAt(0) + code.slice(1).toLowerCase().replaceAll("_", " "));
const units = (items: { quantity: number }[]) => items.reduce((sum, { quantity }) => sum + quantity, 0);

const buyer = { businessName: true, email: true, phone: true, addresses: { where: { kind: "SHIPPING" }, select: { name: true, city: true, stateCode: true, pincode: true } } } satisfies Prisma.OrderSelect;
const buyerName = ({ businessName, addresses, email }: { businessName: string | null; addresses: { name: string }[]; email: string }) => businessName ?? addresses[0]?.name ?? email;

const orders = defineExport({
  list: "orders",
  title: "Orders",
  permission: "orders:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.order.findMany({
      // Checkouts that were never finished are not orders. The list on the screen leaves them out too.
      where: { ...created, status: { not: "EXPIRED" }, AND: [assignedScope(staff)] },
      select: {
        ...buyer, number: true, createdAt: true, status: true, paymentMethod: true, gstin: true, taxIncluded: true, subtotalPaise: true, couponPaise: true, shippingPaise: true, taxPaise: true, totalPaise: true,
        dispatchedAt: true, deliveredAt: true, items: { select: { quantity: true } }, payment: { select: { status: true, refundedPaise: true } }, invoice: { select: { number: true } }, assignedStaff: name,
      },
      ...newest,
    }),
  columns: [
    ["Order", "text", (row) => row.number],
    ["Placed", "text", (row) => indiaDay(row.createdAt)],
    ["Status", "text", (row) => words(row.status)],
    ["Payment method", "text", (row) => words(row.paymentMethod)],
    ["Paid", "text", (row) => yesNo(row.payment?.status === "PAID")],
    ["Buyer", "text", buyerName],
    ["GSTIN", "text", (row) => row.gstin],
    ["Email", "text", (row) => row.email],
    ["Phone", "text", (row) => row.phone],
    ["City", "text", (row) => row.addresses[0]?.city ?? null],
    ["State", "text", (row) => GST_STATES[row.addresses[0]?.stateCode as keyof typeof GST_STATES] ?? null],
    ["PIN code", "text", (row) => row.addresses[0]?.pincode ?? null],
    ["Units", "number", (row) => units(row.items)],
    ["Goods and delivery include GST", "text", (row) => yesNo(row.taxIncluded)],
    ["Goods", "money", (row) => row.subtotalPaise],
    ["Coupon discount", "money", (row) => row.couponPaise],
    ["Delivery", "money", (row) => row.shippingPaise],
    ["GST", "money", (row) => row.taxPaise],
    ["Total with GST", "money", (row) => row.totalPaise],
    ["Refunded", "money", (row) => row.payment?.refundedPaise ?? 0],
    ["Invoice", "text", (row) => row.invoice?.number ?? null],
    ["Dispatched", "text", (row) => indiaDay(row.dispatchedAt)],
    ["Delivered", "text", (row) => indiaDay(row.deliveredAt)],
    ["Assigned to", "text", (row) => row.assignedStaff?.name ?? null],
  ],
});

const quotes = defineExport({
  list: "quotes",
  title: "Quotes",
  permission: "quotes:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.quote.findMany({
      where: { ...created, AND: [assignedScope(staff)] },
      select: {
        number: true, createdAt: true, status: true, validUntil: true, sentAt: true, shippingPaise: true, organisation: { select: { legalName: true, gstin: true } }, customer: { select: { name: true, email: true } },
        items: { select: { quantity: true, unitPricePaise: true } }, order: { select: { number: true } }, assignedStaff: name,
      },
      ...newest,
    }),
  columns: [
    ["Quote", "text", (row) => row.number],
    ["Asked", "text", (row) => indiaDay(row.createdAt)],
    ["Status", "text", (row) => words(statusOf(row))],
    ["Business", "text", (row) => row.organisation.legalName],
    ["GSTIN", "text", (row) => row.organisation.gstin],
    ["Contact", "text", (row) => row.customer.name],
    ["Email", "text", (row) => row.customer.email],
    ["Products", "number", (row) => row.items.length],
    ["Units", "number", (row) => units(row.items)],
    ["Goods without GST", "money", (row) => row.items.reduce((sum, { quantity, unitPricePaise }) => sum + quantity * unitPricePaise, 0)],
    ["Delivery without GST", "money", (row) => row.shippingPaise],
    ["Sent", "text", (row) => indiaDay(row.sentAt)],
    ["Valid until", "text", (row) => row.validUntil && toDay(row.validUntil)],
    ["Order", "text", (row) => row.order?.number ?? null],
    ["Assigned to", "text", (row) => row.assignedStaff?.name ?? null],
  ],
});

const returns = defineExport({
  list: "returns",
  title: "Returns",
  permission: "returns:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.returnRequest.findMany({
      where: { ...created, order: assignedScope(staff) },
      select: {
        createdAt: true, status: true, reason: true, needsPickup: true, decidedAt: true, completedAt: true, decidedBy: name, order: { select: { ...buyer, number: true } },
        items: { select: { quantity: true, orderItem: { select: { sku: true } } }, orderBy: { id: "asc" } }, refunds: { where: { status: { not: "REJECTED" } }, select: { amountPaise: true } },
      },
      ...newest,
    }),
  columns: [
    ["Order", "text", (row) => row.order.number],
    ["Asked", "text", (row) => indiaDay(row.createdAt)],
    ["Status", "text", (row) => words(row.status)],
    ["Reason", "text", (row) => words(row.reason)],
    ["Buyer", "text", (row) => buyerName(row.order)],
    ["Email", "text", (row) => row.order.email],
    ["Phone", "text", (row) => row.order.phone],
    ["Units", "number", (row) => units(row.items)],
    ["Units by SKU", "text", (row) => row.items.map(({ quantity, orderItem }) => `${orderItem.sku}: ${quantity}`).join("; ")],
    ["Goods must come back", "text", (row) => yesNo(row.needsPickup)],
    ["Refund", "money", (row) => row.refunds.reduce((sum, { amountPaise }) => sum + amountPaise, 0)],
    ["Decided", "text", (row) => indiaDay(row.decidedAt)],
    ["Decided by", "text", (row) => row.decidedBy?.name ?? null],
    ["Completed", "text", (row) => indiaDay(row.completedAt)],
  ],
});

const refunds = defineExport({
  list: "refunds",
  title: "Refunds",
  permission: "refunds:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.refund.findMany({
      where: { ...created, order: assignedScope(staff) },
      select: {
        createdAt: true, status: true, method: true, amountPaise: true, reason: true, completedAt: true, requestedBy: name, decidedBy: name, creditNote: { select: { number: true } }, order: { select: { ...buyer, number: true } },
      },
      ...newest,
    }),
  columns: [
    ["Order", "text", (row) => row.order.number],
    ["Started", "text", (row) => indiaDay(row.createdAt)],
    ["Status", "text", (row) => words(row.status)],
    ["Buyer", "text", (row) => buyerName(row.order)],
    ["Amount", "money", (row) => row.amountPaise],
    ["Paid back through", "text", (row) => (row.method === "ORIGINAL" ? "The original payment" : "Transfer by staff")],
    // Without an employee, what follows the colon is what the buyer wrote when cancelling.
    ["Reason", "text", (row) => (row.requestedBy ? row.reason : row.reason.split(":")[0]!)],
    ["Requested by", "text", (row) => row.requestedBy?.name ?? "System"],
    ["Decided by", "text", (row) => row.decidedBy?.name ?? null],
    ["Credit note", "text", (row) => row.creditNote?.number ?? null],
    ["Completed", "text", (row) => indiaDay(row.completedAt)],
  ],
});

const customers = defineExport({
  list: "customers",
  title: "Customers",
  permission: "customers:export",
  dated: true,
  load: async ({ db, staff, created }) => {
    const rows = await db.customer.findMany({
      where: { ...created, AND: [visibleTo(staff)] },
      select: {
        name: true, email: true, phone: true, status: true, createdAt: true, _count: { select: { orders: { where: assignedScope(staff) } } },
        memberships: { where: { status: "ACTIVE", organisation: { status: "APPROVED" } }, select: { organisation: { select: { legalName: true } } } },
      },
      ...newest,
    });
    return rows.map((row) => ({ ...row, orders: can(staff, "orders:read") ? row._count.orders : null }));
  },
  columns: [
    ["Name", "text", (row) => row.name],
    ["Email", "text", (row) => row.email],
    ["Phone", "text", (row) => row.phone],
    ["Status", "text", (row) => (row.status === "DISABLED" ? "Blocked" : "Active")],
    ["Business", "text", (row) => row.memberships[0]?.organisation.legalName ?? null],
    ["Orders", "number", (row) => row.orders],
    ["Joined", "text", (row) => indiaDay(row.createdAt)],
  ],
});

const organisations = defineExport({
  list: "organisations",
  title: "Business accounts",
  permission: "organisations:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.organisation.findMany({
      where: { ...created, AND: [assignedScope(staff)] },
      select: {
        legalName: true, gstin: true, businessType: true, status: true, contactName: true, contactPhone: true, createdAt: true, submittedAt: true, priceList: name, assignedStaff: name,
        members: { where: { role: "OWNER" }, select: { customer: { select: { email: true } } } },
      },
      ...newest,
    }),
  columns: [
    ["Business", "text", (row) => row.legalName],
    ["GSTIN", "text", (row) => row.gstin],
    ["Type", "text", (row) => words(row.businessType)],
    ["Status", "text", (row) => words(row.status)],
    ["Contact", "text", (row) => row.contactName],
    ["Phone", "text", (row) => row.contactPhone],
    ["Email", "text", (row) => row.members[0]?.customer.email ?? null],
    ["Price list", "text", (row) => row.priceList?.name ?? "Default"],
    ["Applied", "text", (row) => indiaDay(row.createdAt)],
    ["Last sent in", "text", (row) => indiaDay(row.submittedAt)],
    ["Assigned to", "text", (row) => row.assignedStaff?.name ?? null],
  ],
});

const leads = defineExport({
  list: "leads",
  title: "Leads",
  permission: "leads:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.lead.findMany({
      where: { ...created, AND: [assignedScope(staff)] },
      select: {
        name: true, company: true, email: true, phone: true, source: true, status: true, waitingSince: true, followUpAt: true, convertedAt: true, lostReason: true, createdAt: true, product: name, assignedStaff: name,
      },
      ...newest,
    }),
  columns: [
    ["Name", "text", (row) => row.name],
    ["Company", "text", (row) => row.company],
    ["Email", "text", (row) => row.email],
    ["Phone", "text", (row) => row.phone],
    ["Came through", "text", (row) => words(row.source)],
    ["Product", "text", (row) => row.product?.name ?? null],
    ["Status", "text", (row) => words(row.status)],
    ["Received", "text", (row) => indiaDay(row.createdAt)],
    ["Waiting for an answer since", "text", (row) => indiaDay(row.waitingSince)],
    ["Reminder", "text", (row) => indiaDay(row.followUpAt)],
    ["Converted", "text", (row) => indiaDay(row.convertedAt)],
    ["Why lost", "text", (row) => row.lostReason],
    ["Assigned to", "text", (row) => row.assignedStaff?.name ?? null],
  ],
});

const complaints = defineExport({
  list: "complaints",
  title: "Complaints",
  permission: "complaints:export",
  dated: true,
  load: ({ db, staff, created }) =>
    db.grievance.findMany({
      where: { ...created, AND: [assignedScope(staff)] },
      select: {
        number: true, category: true, status: true, name: true, email: true, phone: true, subject: true, acknowledgeBy: true, acknowledgedAt: true, resolveBy: true, resolvedAt: true, createdAt: true,
        order: { select: { number: true } }, assignedStaff: name,
      },
      ...newest,
    }),
  columns: [
    ["Complaint", "text", (row) => row.number],
    ["Received", "text", (row) => indiaDay(row.createdAt)],
    ["About", "text", (row) => words(row.category)],
    ["Subject", "text", (row) => row.subject],
    ["Status", "text", (row) => words(row.status)],
    ["Name", "text", (row) => row.name],
    ["Email", "text", (row) => row.email],
    ["Phone", "text", (row) => row.phone],
    ["Order", "text", (row) => row.order?.number ?? null],
    ["Answer by", "text", (row) => indiaDay(row.acknowledgeBy)],
    ["Answered", "text", (row) => indiaDay(row.acknowledgedAt)],
    ["Settle by", "text", (row) => indiaDay(row.resolveBy)],
    ["Settled", "text", (row) => indiaDay(row.resolvedAt)],
    ["Assigned to", "text", (row) => row.assignedStaff?.name ?? null],
  ],
});

const defaultPrice = (kind: "RETAIL" | "WHOLESALE", prices: { pricePaise: number; priceList: { defaultFor: string | null } }[]) => prices.find(({ priceList }) => priceList.defaultFor === kind)?.pricePaise ?? null;
/** The import reads what follows the last colon as the quantity, so a name with a colon needs one more. */
const ingredient = ({ name: label, quantity }: { name: string; quantity: string | null }) => (quantity ? `${label}: ${quantity}` : label.includes(":") ? `${label}:` : label);

type ProductRow = Awaited<ReturnType<typeof loadProducts>>[number];
async function loadProducts({ db, staff }: Load) {
  const [categories, variants] = await Promise.all([
    db.category.findMany({ select: { id: true, parentId: true, name: true } }),
    db.productVariant.findMany({
      where: { archivedAt: null, product: { status: { not: "ARCHIVED" } } },
      select: {
        name: true, sku: true, barcode: true, netQuantity: true, weightGrams: true, mrpPaise: true, wholesaleMinQuantity: true, wholesaleMultiple: true,
        prices: { where: { minQuantity: 1, priceList: { defaultFor: { not: null } } }, select: { pricePaise: true, priceList: { select: { defaultFor: true } } } },
        product: {
          select: {
            name: true, brandName: true, summary: true, description: true, searchKeywords: true, regulatoryClass: name, taxClass: { select: { hsnCode: true } }, categories: { select: { categoryId: true } }, compliance: true,
            ingredients: { orderBy: { position: "asc" } }, nutrients: { orderBy: { position: "asc" } },
          },
        },
      },
      orderBy: [{ product: { name: "asc" } }, { productId: "asc" }, { position: "asc" }, { id: "asc" }],
      take,
    }),
  ]);
  const byId = new Map(categories.map((row) => [row.id, row]));
  const path = (id: bigint): string => {
    const { name: label, parentId } = byId.get(id)!;
    return parentId === null ? label : `${path(parentId)} > ${label}`;
  };
  return variants.map(({ product, prices, ...variant }) => ({
    ...variant,
    product,
    categories: product.categories.map(({ categoryId }) => path(categoryId)).join("; "),
    retailPaise: can(staff, "pricing:read") ? defaultPrice("RETAIL", prices) : null,
    wholesalePaise: can(staff, "pricing:read") ? defaultPrice("WHOLESALE", prices) : null,
  }));
}

const PRODUCT_CELLS: Record<ImportColumn, [ColumnType, (row: ProductRow) => Cell]> = {
  product: ["text", ({ product }) => product.name],
  brand: ["text", ({ product }) => product.brandName],
  classification: ["text", ({ product }) => product.regulatoryClass.name],
  hsn: ["text", ({ product }) => product.taxClass?.hsnCode ?? null],
  categories: ["text", (row) => row.categories],
  summary: ["text", ({ product }) => product.summary],
  description: ["text", ({ product }) => product.description],
  keywords: ["text", ({ product }) => product.searchKeywords],
  usage: ["text", ({ product }) => product.compliance?.usage ?? null],
  warnings: ["text", ({ product }) => product.compliance?.warnings ?? null],
  allergens: ["text", ({ product }) => product.compliance?.allergens ?? null],
  storage: ["text", ({ product }) => product.compliance?.storage ?? null],
  bestBefore: ["text", ({ product }) => product.compliance?.bestBefore ?? null],
  servingSize: ["text", ({ product }) => product.compliance?.servingSize ?? null],
  licence: ["text", ({ product }) => product.compliance?.licenceNumber ?? null],
  manufacturer: ["text", ({ product }) => product.compliance?.manufacturerName ?? null],
  manufacturerAddress: ["text", ({ product }) => product.compliance?.manufacturerAddress ?? null],
  marketer: ["text", ({ product }) => product.compliance?.marketerName ?? null],
  marketerAddress: ["text", ({ product }) => product.compliance?.marketerAddress ?? null],
  country: ["text", ({ product }) => product.compliance?.countryOfOrigin ?? null],
  scheduleE1: ["text", ({ product }) => yesNo(product.compliance?.containsScheduleE1)],
  ingredients: ["text", ({ product }) => product.ingredients.map(ingredient).join("; ")],
  nutrients: ["text", ({ product }) => product.nutrients.map(({ name: label, per100, perServing }) => `${label} | ${per100 ?? ""} | ${perServing ?? ""}`).join("; ")],
  variant: ["text", (row) => row.name],
  sku: ["text", (row) => row.sku],
  barcode: ["text", (row) => row.barcode],
  netQuantity: ["text", (row) => row.netQuantity],
  weight: ["number", (row) => row.weightGrams],
  mrp: ["money", (row) => row.mrpPaise],
  retailPrice: ["money", (row) => row.retailPaise],
  wholesalePrice: ["money", (row) => row.wholesalePaise],
  wholesaleMin: ["number", (row) => row.wholesaleMinQuantity],
  wholesaleMultiple: ["number", (row) => row.wholesaleMultiple],
};
/** The import refuses columns it does not know, so this file has exactly its columns. */
const products = defineExport({
  list: "products",
  title: "Products",
  permission: "products:export",
  dated: false,
  load: loadProducts,
  columns: (Object.keys(COLUMNS) as ImportColumn[]).map((column): Column<ProductRow> => [COLUMNS[column], ...PRODUCT_CELLS[column]]),
});

const stock = defineExport({
  list: "stock",
  title: "Stock",
  permission: "stock:export",
  dated: false,
  load: ({ db }) =>
    db.batch.findMany({
      select: {
        batchNumber: true, manufacturedOn: true, expiresOn: true, sellUntil: true, mrpPaise: true, status: true, levels: { select: { onHand: true, reserved: true } },
        variant: { select: { name: true, sku: true, product: name } },
      },
      orderBy: [{ expiresOn: "asc" }, { id: "asc" }],
      take,
    }),
  columns: [
    ["Product", "text", (row) => row.variant.product.name],
    ["Variant", "text", (row) => row.variant.name],
    ["SKU", "text", (row) => row.variant.sku],
    ["Batch", "text", (row) => row.batchNumber],
    ["On hand", "number", (row) => row.levels.reduce((sum, { onHand }) => sum + onHand, 0)],
    ["Held for customers", "number", (row) => row.levels.reduce((sum, { reserved }) => sum + reserved, 0)],
    ["Made on", "text", (row) => toDay(row.manufacturedOn)],
    ["Expires on", "text", (row) => toDay(row.expiresOn)],
    ["Last day of sale", "text", (row) => toDay(row.sellUntil)],
    ["Status", "text", (row) => (row.status !== "ACTIVE" ? words(row.status) : row.expiresOn < indiaDate() ? "Expired" : row.sellUntil < indiaDate() ? "Too close to expiry" : "On sale")],
    ["MRP", "money", (row) => row.mrpPaise],
  ],
});

export const EXPORTS = [orders, quotes, returns, refunds, customers, organisations, leads, complaints, products, stock];
