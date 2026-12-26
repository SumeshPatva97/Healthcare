# Healtheasy: Database Design

Status: draft for owner approval, 2026-12-25. MySQL 8.4 LTS with Prisma migrations.

## 1. Rules for every table

| Rule | Detail |
|---|---|
| Money | Stored as whole paise in integer columns. Never floating point. |
| Tax rates | Stored in basis points, so 1800 means 18%. |
| Time | Stored in UTC and shown in Indian time. Manufacturing and expiry are plain dates. |
| Keys | Internal numeric primary key, plus a random public ID in URLs and API responses. |
| Phone numbers | Stored in international format so duplicates can be matched. |
| Deleting | Business records are archived. Orders, invoices, stock movements and audit logs are never deleted by the application. |
| Migrations | One owner at a time. Reviewed, tested on a copy, and never edited after release. |
| Accounts | A migration account changes the structure. The application account cannot. |

## 2. Module ownership

Only the owning module writes to its tables. Other modules call that module's service.

| Module | Tables |
|---|---|
| Staff access | `staff_users`, `roles`, `permissions`, `role_permissions`, `staff_module_access`, `staff_sessions`, `staff_totp`, `staff_recovery_codes`, `staff_tokens` |
| Customers | `customers`, `customer_addresses`, `customer_sessions`, `customer_totp`, `customer_recovery_codes`, `verification_tokens`, `wishlist_items` |
| Businesses | `organisations`, `organisation_members`, `organisation_documents`, `organisation_reviews` |
| Privacy | `consents`, `data_requests` |
| Catalogue | `brands`, `categories`, `products`, `product_categories`, `product_variants`, `attributes`, `attribute_values`, `variant_attribute_values`, `product_media`, `product_reviews`, `import_jobs` |
| Compliance | `regulatory_classes`, `class_requirements`, `product_compliance`, `product_documents`, `product_nutrients`, `product_ingredients`, `product_approvals` |
| Pricing | `price_lists`, `price_list_items`, `discounts`, `coupons`, `coupon_redemptions`, `tax_classes`, `tax_rates` |
| Stock | `warehouses`, `batches`, `stock_levels`, `stock_movements`, `stock_reservations`, `recalls` |
| Cart and quotes | `carts` (also holds the coupon), `cart_items`, `quotes`, `quote_items` |
| Orders | `orders`, `order_items`, `order_addresses`, `order_item_batches`, `order_status_history`, `order_notes` |
| Payments | `payments`, `payment_events`, `bank_transfers`, `refunds` |
| Shipping | `shipments`, `shipment_events`. Delivery charges are settings, and an order is sent as a whole (A-044). |
| Returns | `return_requests`, `return_items`, `return_photos`, `return_inspections` |
| Invoicing | `invoice_series`, `invoices`, `invoice_lines`, `credit_notes`, `credit_note_lines` |
| CMS | `pages` (also holds policies and articles), `page_versions` (content and search engine settings, published together), `menu_items`, `banners`, `faqs`, `popups`, `redirects`, `media_assets` |
| CRM | `leads` (also holds the source and the open reminder), `lead_activities` (messages from people and what staff did), `newsletter_subscribers`; R2 adds `campaigns` and `assignment_rules` |
| Support | `grievances`, `grievance_messages` |
| Platform | `audit_logs`, `login_throttles`, `notification_templates`, `notification_outbox`, `idempotency_keys`, `settings`, `job_runs` |

## 3. Core relationships

```mermaid
erDiagram
  BRANDS ||--o{ PRODUCTS : has
  REGULATORY_CLASSES ||--o{ PRODUCTS : classifies
  PRODUCTS ||--|{ PRODUCT_VARIANTS : has
  PRODUCT_VARIANTS ||--o{ BATCHES : received_as
  BATCHES ||--o{ STOCK_LEVELS : held_at
  WAREHOUSES ||--o{ STOCK_LEVELS : holds
  STOCK_LEVELS ||--o{ STOCK_MOVEMENTS : changed_by
  PRICE_LISTS ||--o{ PRICE_LIST_ITEMS : contains
  PRODUCT_VARIANTS ||--o{ PRICE_LIST_ITEMS : priced_in
  PRICE_LISTS ||--o{ ORGANISATIONS : assigned_to
  ORGANISATIONS ||--|{ ORGANISATION_MEMBERS : has
  CUSTOMERS ||--o{ ORGANISATION_MEMBERS : joins
  CUSTOMERS |o--o{ ORDERS : places
  ORGANISATIONS |o--o{ ORDERS : buys
  ORDERS ||--|{ ORDER_ITEMS : contains
  ORDER_ITEMS ||--o{ ORDER_ITEM_BATCHES : supplied_from
  BATCHES ||--o{ ORDER_ITEM_BATCHES : supplies
  ORDERS ||--o{ PAYMENTS : paid_by
  PAYMENTS ||--o{ REFUNDS : returned_by
  ORDERS ||--o{ SHIPMENTS : sent_in
  ORDERS ||--o{ INVOICES : billed_by
  INVOICES ||--o{ CREDIT_NOTES : reduced_by
  LEADS ||--o{ LEAD_ACTIVITIES : records
  LEADS }o--o| CUSTOMERS : converts_to
  LEADS }o--o| ORGANISATIONS : converts_to
```

An order without a customer is a guest order. An order with an organisation is a business order.

## 4. Rules enforced by the database

| Table | Constraint |
|---|---|
| `product_variants` | Unique SKU. Unique barcode when present. |
| `batches` | Unique variant and batch number. Expiry after manufacturing date. MRP recorded per batch. |
| `stock_levels` | Unique batch and warehouse. `on_hand >= 0`, `reserved >= 0`, `reserved <= on_hand`. |
| `price_list_items` | Unique list, variant and minimum quantity. |
| `customers`, `staff_users` | Unique email in each table. Unique verified phone for customers. |
| `organisations` | Unique GSTIN among approved businesses. |
| `product_reviews` | One review per product and customer. Rating from 1 to 5. |
| `wishlist_items` | One row per customer and product. |
| `payment_events` | Unique provider and event ID. |
| `idempotency_keys` | Unique key per caller and operation. |
| `invoices`, `credit_notes` | Unique document number. The number is taken inside the transaction that creates the document, so a failed one leaves no gap. |
| `carts` | One cart per customer and per guest. |
| `notification_outbox` | Unique event, recipient and channel. |
| `leads` | An email or a phone number is required. |
| `audit_logs`, `consents`, `lead_activities`, `organisation_reviews`, `product_approvals`, `page_versions`, `recalls`, `stock_movements` | The application account can only add and read. Rights are set in `healthcare-api/scripts/apply-grants.ts`. |

## 5. Main indexes

| Need | Index |
|---|---|
| Store listing | Products by status and category; variants by product |
| Product search | Full-text on product name, search keywords and brand name copy |
| Stock allocation | Batches by variant, status and expiry |
| Expired reservations | Reservations by status and expiry time |
| Order screens | Orders by status and date, customer and date, organisation and date, assignee and status |
| Reviews on a product page | Reviews by product, status and date |
| Lead screens | Leads by assignee and status, waiting time, phone, email |
| Reminders | Leads by reminder time |
| Audit viewer | Audit logs by entity, actor and date |

## 6. Critical transactions

**Reserve stock at checkout.** Lock the variant's sellable stock rows in expiry order, check quantity, raise `reserved`, and save the reservation, order and items. All succeed or none do. A deadlock is retried a limited number of times.

**Confirm payment.** Record the provider event once, lock the order, update the payment, mark the reservation as confirmed so it no longer expires, and add the notification to the outbox. A late payment confirms the order when stock is still there, and is refunded otherwise. A second payment is reported to staff.

**Dispatch.** Check payment rules and batch eligibility again, lower `on_hand` and `reserved`, add stock movements, save which batches the buyer got, take the next invoice number, and create the invoice and shipment.

**Refund.** Lock the payment, check that earlier refunds plus this one do not exceed the amount paid, save the refund, then call the provider. The provider's response is recorded separately so a timeout cannot cause a second refund.

External services are never called while a database transaction is open.

## 7. Price selection

1. Use the price list assigned to the business.
2. Otherwise, use the default wholesale list for approved businesses.
3. Otherwise, use the retail list.

If a variant has no price in the assigned list, the default wholesale list is used, and then the retail price without its GST (A-014, A-030). Within the chosen list, the highest quantity break that applies is used. The retail selling price cannot exceed the lowest MRP among the batches available for sale.

## 8. Snapshots on orders and invoices

Each order item copies the product name, SKU, HSN code, unit price, discount, tax rate and tax amount. Each order copies its addresses, GSTIN and place of supply. Past documents therefore never depend on current product or tax data.

## 9. Sensitive data and retention

| Data | Protection |
|---|---|
| Passwords | Argon2id hash |
| TOTP secrets | Encrypted, with the key kept outside the database |
| Recovery codes, reset tokens, session tokens, OTPs | Hashed |
| Business documents | Private storage; the database holds only a reference |
| Refund bank details for cash orders | Encrypted, visible only to refund staff, removed after settlement |
| Audit values | Personal fields masked; secrets never recorded |

On a valid deletion request, personal details are removed or anonymised. Records that tax law requires are kept. The adviser must confirm the retention periods.
