# Healtheasy: Requirements and Acceptance Criteria

Status: draft for owner approval, 2026-12-25. IDs such as D-021 refer to the [decision log](DECISION_LOG.md).

- **R1** is Release 1: the store, B2B ordering, payments, stock, core CMS and basic lead capture.
- **R2** is Release 2: the full CRM pipeline, advanced reports and campaigns.
- "Configurable" means an authorised person can change it in the admin panel without a developer.

A module is complete only when its screens, API, database, permissions and automated tests work together. A mocked integration is never reported as complete.

## 1. Customers and business accounts (R1)

| ID | Requirement |
|---|---|
| CUS-1 | Register, log in, log out, reset password, verify email and phone. |
| CUS-2 | Manage profile, addresses, wishlist, orders, returns and active login sessions. |
| CUS-3 | Optional TOTP 2FA with backup recovery codes. |
| CUS-4 | Guest checkout for retail customers. Business orders always need an approved account. |
| CUS-5 | A business applies with its name, GSTIN, business type, contact and documents. Staff approve, reject or ask for more information. |
| CUS-6 | An approved business account can have several users. |

Acceptance criteria:

1. A person who is not in an approved business never receives wholesale prices from the API, including through search, cart or direct requests.
2. Suspending a business removes wholesale access on the next request.
3. A password reset ends all other sessions for that account.
4. Repeated failed logins are slowed and then temporarily blocked, and are recorded in the audit log.
5. Two businesses cannot be approved with the same GSTIN.
6. Business documents can be opened only by authorised staff through short-lived links.

## 2. Catalogue and compliance (R1)

| ID | Requirement |
|---|---|
| CAT-1 | Products, variants, categories, subcategories, brands, attributes and image galleries. Brands are marked as owned or third-party. |
| CAT-2 | Search, filters, sorting and pagination, including a country of origin filter. |
| CAT-3 | Product page with price, MRP, ingredients, nutrition, usage, warnings, allergens, manufacturer, marketer, net quantity, country of origin and best-before information. |
| CAT-4 | Each product has a regulatory classification: food, supplement, Ayurvedic or general wellness. The classification sets which fields and documents are required. |
| CAT-5 | Products move through draft, compliance review, published and archived. |
| CAT-6 | Product import from Excel or CSV, with a preview and a row-by-row error report. |
| CAT-7 | Reviews from verified buyers, published after moderation. |

Acceptance criteria:

1. A product cannot be published while a field or document required by its classification is missing.
2. Publishing needs approval from a person with the product approval permission.
3. SKU and barcode are unique, enforced by the database.
4. A retail price above the MRP is rejected.
5. An archived product disappears from the store but stays visible on past orders.
6. An import with errors changes nothing until the errors are fixed or those rows are skipped by choice.
7. A product marked as containing a Schedule E(1) ingredient cannot be published (see section 12).

## 3. Pricing (R1)

| ID | Requirement |
|---|---|
| PRC-1 | Retail and wholesale price lists. A business can be given its own list. |
| PRC-2 | Quantity price breaks, minimum order quantity and order multiples per variant. |
| PRC-3 | Scheduled discounts and coupons with limits by date, amount, usage and customer. |
| PRC-4 | GST rates by HSN code with start and end dates. |

Acceptance criteria:

1. All prices, discounts, tax and shipping are calculated by the API. Amounts sent by a browser are ignored.
2. Retail prices include GST. Business prices show GST separately.
3. An order below the minimum quantity is rejected by the API with a clear message.
4. Changing a price or tax rate never changes an existing order or invoice.
5. A usage-limited coupon cannot exceed its limit when used by several people at once.

## 4. Stock and batches (R1)

| ID | Requirement |
|---|---|
| INV-1 | Stock held by variant, batch and warehouse, with manufacturing and expiry dates. |
| INV-2 | Every change creates a permanent stock movement with a reason and the person responsible. |
| INV-3 | Checkout reserves stock for a limited time. Earliest expiry is allocated first. |
| INV-4 | A batch stops selling below 30% of its shelf life or below 60 days remaining. Configurable by category. |
| INV-5 | Low-stock and near-expiry alerts. |
| INV-6 | Batch recall: block a batch and list every affected order and customer. |

Acceptance criteria:

1. When 50 buyers compete for the last 10 units, exactly 10 units are sold.
2. Current stock always equals the sum of its movements. A daily check reports any difference.
3. An expired reservation returns stock without staff action.
4. A blocked, expired or near-expiry batch cannot be allocated or dispatched.
5. A returned item does not become sellable until an inspection is recorded.

## 5. Cart, checkout and payments (R1)

| ID | Requirement |
|---|---|
| CHK-1 | Cart is kept between visits. A guest cart merges on login. |
| CHK-2 | PIN code check on the product page and at checkout. |
| CHK-3 | Retail shipping: flat Rs 60, free above Rs 999. Business shipping: by weight or included in the quote. |
| CHK-4 | UPI, cards, net banking and wallets through a payment adapter, with Razorpay first. |
| CHK-5 | Cash on delivery for retail orders up to Rs 2,000, confirmed by phone OTP. |
| CHK-6 | Business orders are paid online or by bank transfer confirmed by staff, before dispatch. |
| CHK-7 | Business orders above a configurable value become a quote request. An accepted quote converts to an order. |

Acceptance criteria:

1. Pressing Pay twice, refreshing or a network retry creates one order and one charge.
2. An order is marked paid only after the provider's signed confirmation is verified. The browser result alone is not trusted.
3. A repeated provider message has no further effect.
4. If payment succeeds after the reservation has expired, the order is either fulfilled from available stock or refunded, and staff are alerted.
5. An unpaid business order cannot be dispatched.
6. Card details never reach Healtheasy's servers.

## 6. Orders, shipping, returns and refunds (R1)

| ID | Requirement |
|---|---|
| ORD-1 | Search, filter, assign and process orders. Internal notes. |
| ORD-2 | Courier booking and tracking through an adapter, with Shiprocket first. Manual booking as a fallback. |
| ORD-3 | GST invoice issued at dispatch. Credit note issued for refunds after an invoice. |
| ORD-4 | Free cancellation before dispatch. |
| ORD-5 | Returns within 7 days of delivery for damaged, wrong, defective or expired items, with photos. |
| ORD-6 | Refund to the original method, or by UPI or bank transfer for cash orders. |
| ORD-7 | Export of invoices and credit notes for accounting software. |

Acceptance criteria:

1. Order status can change only in permitted steps. For example, a delivered order cannot return to unpaid.
2. Cancelling a paid order releases its stock and starts its refund.
3. Invoice numbers are unique and continuous within each financial year.
4. Total refunds can never exceed the amount paid.
5. A refund above the approval limit is not sent until a different authorised person approves it.
6. GST is split correctly into CGST and SGST, or IGST, based on the place of supply.

## 7. CMS (core in R1)

| ID | Requirement | Release |
|---|---|---|
| CMS-1 | Homepage sections, banners, menus, header, footer and static pages. | R1 |
| CMS-2 | Policies, FAQs, About Us, Contact Us and articles. | R1 |
| CMS-3 | Media library, and SEO titles, descriptions and redirects. | R1 |
| CMS-4 | Draft, preview, publish, unpublish, schedule and restore an earlier version. | R1 |
| CMS-5 | Promotional popups and newsletter sign-up. | R1 |
| CMS-6 | Custom landing pages with their own forms, and newsletter campaigns. | R2 |

Acceptance criteria:

1. Staff can change homepage content and see it live within one minute without a deployment.
2. Drafts are not reachable by the public.
3. Scheduled content is published within one minute of its set time.
4. Editors can use only safe content blocks. Scripts cannot be inserted.

## 8. Leads and CRM

| ID | Requirement | Release |
|---|---|---|
| CRM-1 | Contact, product enquiry, general enquiry, feedback and business application forms create leads. | R1 |
| CRM-2 | Manual lead entry, search, filters, assignment and reassignment. | R1 |
| CRM-3 | Statuses: New, Contacted, Interested, Follow-up Required, Qualified, Converted, Lost. | R1 |
| CRM-4 | Notes, history and one open follow-up reminder per lead. | R1 |
| CRM-5 | Link a lead to its customer or business account on conversion. | R1 |
| CRM-6 | Visual pipeline, calls, multiple reminders, automatic assignment, and duplicate merging. | R2 |
| CRM-7 | Campaigns, source performance, conversion and employee reports. | R2 |

Acceptance criteria:

1. A form submission is saved even if email sending fails.
2. A submission matching an existing phone or email is flagged and linked, not silently duplicated.
3. Staff cannot open a lead assigned to someone else, even by guessing its address.
4. Conversion links to an existing customer when one matches, and keeps the full lead history.
5. Newsletter-only sign-ups are stored as subscribers and create a lead only if that setting is on.

## 9. Employees, security and audit (R1)

| ID | Requirement |
|---|---|
| SEC-1 | Superadmin, Admin, Manager and Staff, as set out in the [permission matrix](RBAC_PERMISSION_MATRIX.md). |
| SEC-2 | Mandatory 2FA for Superadmin, Admin and Manager. Configurable by role. |
| SEC-3 | Recovery codes, and a controlled 2FA reset. |
| SEC-4 | Audit log of every operation listed in section 11 of the project brief. |

Acceptance criteria:

1. Every admin API route has an automated test proving that a person without permission is refused.
2. A role that requires 2FA cannot use the admin panel until 2FA is set up.
3. The application's database account cannot update or delete audit records.
4. TOTP secrets are encrypted. Recovery codes are hashed and work once.
5. Passwords, tokens, payment secrets and OTPs never appear in logs. Automated tests check this.
6. Disabling an employee ends their sessions immediately.
7. The last active Superadmin cannot be disabled or demoted.

## 10. Notifications and reports

| ID | Requirement | Release |
|---|---|---|
| NOT-1 | Order, payment, shipping, refund, account, business approval, lead assignment and reminder messages. | R1 |
| NOT-2 | Amazon SES for email and MSG91 for SMS, through replaceable adapters. Editable templates. | R1 |
| NOT-3 | WhatsApp messages. | R2 |
| REP-1 | Sales, orders, stock, near-expiry, refunds and new leads, with date filters. | R1 |
| REP-2 | Authorised CSV and Excel export. Audit log viewer. | R1 |
| REP-3 | Employee, campaign, conversion and customer analysis. | R2 |

Acceptance criteria:

1. The same event never sends the same message twice, including after a retry.
2. A failed message is retried, then shown to staff.
3. Marketing messages go only to people who agreed, and every email has an unsubscribe link.
4. Report totals match the underlying orders and invoices in automated tests.
5. Every export is recorded in the audit log.

## 11. Design and quality (R1)

| ID | Requirement |
|---|---|
| UX-1 | Midnight Clinical direction: deep navy with teal accents. Green accent for Ayurvedic and herbal sections. |
| UX-2 | Dark by default, optional light mode. Glass on navigation and overlays, solid surfaces behind information. |
| UX-3 | English at launch, with all interface text ready for translation. |

Acceptance criteria:

1. Main journeys meet WCAG 2.2 AA in both themes, including contrast and keyboard use.
2. Glass effects have a solid fallback for unsupported browsers and for people who reduce transparency or motion.
3. On a mid-range phone with a 4G connection, the home, listing and product pages reach a Largest Contentful Paint of 2.5 seconds or less.
4. 95% of catalogue API requests finish within 300 ms at 100 simultaneous users.
5. A full restore from backup is tested before launch.

## 12. Legal and compliance

This is planning input, not legal advice. A qualified adviser must review it before launch (R-003).

| Topic | What the sources say | What the platform does |
|---|---|---|
| Food shelf life | FSSAI: at least 30% of shelf life or 45 days before expiry, at delivery ([FSSAI advisory report](https://www.newsonair.gov.in/fssai-directs-e-commerce-fbos-to-ensure-minimum-30-shelf-life-for-delivered-products-to-enhance-food-safety-standards)) | INV-4 stops sales at 30% or 60 days, leaving time for delivery. |
| Ayurvedic medicines | Products with Schedule E(1) ingredients may be sold online only with a valid prescription ([CCPA advisory](https://en.vikaspedia.in/health/ayush/ccpa-issues-advisory-to-ecommerce-platforms-on-sale-of-ayurvedic-siddha-and-unani-drugs)) | These products are excluded at launch (A-011). |
| Country of origin | 2026 rules add a searchable, sortable filter for imported goods ([summary](https://www.scconline.com/blog/post/2026/02/21/legal-metrology-packaged-commodities-amendment-rules-2026-explained/)). A second amendment appears to move the date to July 2027 ([entry](https://teamleaseregtech.com/updates/article/55254/legal-metrology-packaged-commodities-second-amendment-rules-2026/)); the adviser should confirm. | Included from launch, whichever date applies. |
| Complaints | Named grievance officer, 48-hour acknowledgement, resolution within one month ([2020 rules](https://www.legitquest.com/act/consumer-protection-e-commerce-rules-2020/91C8)) | Complaint tickets with deadline alerts (R1). |
| Privacy | Main duties under the data protection rules start around May 2027 ([PIB](https://pib.gov.in/PressReleasePage.aspx?PRID=2190655)) | Consent records, and access, correction and deletion requests (R1). |
| E-invoicing | Reported threshold is Rs 5 crore turnover ([Tally guide](https://tallysolutions.com/gst/e-invoicing-limit-india/)) | Adapter planned. Switched on only if the accountant confirms it is needed. |
| Health claims | No disease-treatment claims or guaranteed outcomes | Claims are checked during compliance review. Reviews are moderated. |

The platform does not collect medical histories.

## 13. Not included

- Marketplace vendors, commissions and payouts
- Prescription medicines, medical devices and Schedule E(1) Ayurvedic products
- International orders and temperature-controlled delivery
- B2B credit (considered for R2)
- Mobile apps, subscriptions and loyalty points
