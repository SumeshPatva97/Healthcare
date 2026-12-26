# Healtheasy: Decision Log

Current phase: Phase 2 (Database, login, roles and audit). Phase 0 and the Phase 1 design were approved on 2026-12-25.

The official copy of this file is in `C:\Projects\healtheasy`. The copy in OneDrive is the Phase 0 snapshot.

| Status | Meaning |
|---|---|
| Approved | Confirmed by the project owner. Not to be asked again. |
| Provisional | Planning assumption set by the owner. Confirm before anything depends on it permanently. |
| Proposed | Recommended by the architect. Awaiting owner approval. |
| Open | Question asked or queued. No answer yet. |

## Approved

| ID | Area | Decision | Date |
|---|---|---|---|
| D-001 | Brand | Working brand name is Healtheasy. | 2026-12-25 |
| D-002 | Business | Own brand plus multiple third-party brands. Owned and third-party brands are distinguished in the data. | 2026-12-25 |
| D-003 | Catalogue | Healthcare, nutrition, supplements, Ayurvedic, herbal and other applicable categories. | 2026-12-25 |
| D-004 | Sales | Both B2C and B2B, served by one storefront. | 2026-12-25 |
| D-005 | B2B | Customer types, business organisation accounts, business verification and approval. | 2026-12-25 |
| D-006 | Pricing | Retail and wholesale price lists, configurable MOQ, bulk ordering. | 2026-12-25 |
| D-007 | Design | Premium healthcare brand, Liquid Glass design language. | 2026-12-25 |
| D-008 | Design | Dark mode by default, low-light friendly. Light mode is optional. | 2026-12-25 |
| D-009 | Design | Readability, contrast and keyboard access take priority over visual effects. | 2026-12-25 |
| D-010 | Structure | Three independent applications: healthcare-storefront, healthcare-admin-panel, healthcare-api. Documentation is kept separately. | 2026-12-25 |
| D-011 | Frontend | Next.js, React, TypeScript, Tailwind CSS. | 2026-12-25 |
| D-012 | Admin | Separate Next.js application containing CMS and CRM. | 2026-12-25 |
| D-013 | Backend | Node.js, Express, TypeScript, REST. | 2026-12-25 |
| D-014 | Database | MySQL 8 with Prisma and migration-based schema changes. | 2026-12-25 |
| D-015 | Roles | Superadmin, Admin, Manager, Staff, with granular permissions enforced in the backend. | 2026-12-25 |
| D-016 | Security | TOTP 2FA, enforceable per role. Complete, protected audit logs. | 2026-12-25 |
| D-017 | Inventory | Inventory, orders and stock movements are transaction-safe. | 2026-12-25 |
| D-018 | Compliance | Product regulatory information depends on the product's classification. No unsupported medical claims. | 2026-12-25 |
| D-019 | CMS | Website content is managed from the admin panel without a developer. | 2026-12-25 |
| D-020 | CRM | Leads, follow-ups, assignments, reminders and conversion workflows. | 2026-12-25 |
| D-021 | Business | Healtheasy buys and resells all stock as the single seller. No vendor logins, commissions or payouts. (Q-001) | 2026-12-25 |
| D-022 | Catalogue | Launch with foods, supplements and Ayurvedic products. Medicines and medical devices are excluded at launch. (Q-002) | 2026-12-25 |
| D-023 | B2B | Wholesale prices are visible only after business approval. Approved businesses order online. Orders above a configurable value go through a quote. (Q-003) | 2026-12-25 |
| D-024 | Scale | Plan for up to 500 product variants, 100 orders a day and one warehouse. The database supports more warehouses later. (Q-004) | 2026-12-25 |
| D-025 | Release 1 | Store, B2B ordering, payments, stock, core CMS and basic lead capture. Includes the login, roles, 2FA and audit foundations. (Q-005) | 2026-12-25 |
| D-026 | Release 2 | Full CRM pipeline, advanced reports and campaigns. (Q-005) | 2026-12-25 |
| D-027 | Payments | UPI, cards, net banking and wallets. Razorpay is the first adapter; the provider stays replaceable. (Q-006) | 2026-12-25 |
| D-028 | Payments | Cash on delivery for retail customers only, up to Rs 2,000 per order (configurable in admin), confirmed by phone OTP. (Q-007) | 2026-12-25 |
| D-029 | B2B | Full payment before dispatch, online or by bank transfer confirmed by staff. Credit is considered for Release 2. (Q-008) | 2026-12-25 |
| D-030 | Invoicing | The platform issues all GST invoices and credit notes and exports them to accounting software. Retail prices include GST; business prices show it separately. (Q-009) | 2026-12-25 |
| D-031 | Returns | Free cancellation before dispatch. Returns within 7 days for damaged, wrong, defective or expired items; no change-of-mind returns on opened products. Returned stock is inspected before any resale. (Q-010) | 2026-12-25 |
| D-032 | Refunds | Refund to the original payment method, or by UPI or bank transfer for cash orders. Manager or Admin approval above a configurable amount. (Q-010) | 2026-12-25 |
| D-033 | Shipping | Deliver anywhere in India where the courier serves the PIN code, checked on the product page and at checkout. No international orders. (Q-011) | 2026-12-25 |
| D-034 | Shipping | Courier aggregator with Shiprocket as the first adapter; replaceable. Manual booking and tracking entry for bulk orders and as a fallback. (Q-012) | 2026-12-25 |
| D-035 | Shipping | Retail: flat Rs 60, free above Rs 999 (starting figures). Business: by weight, or included in the quote. All configurable in admin. (Q-013) | 2026-12-25 |
| D-036 | Inventory | A batch stops selling below 30% of its shelf life or below 60 days remaining, whichever comes first. Configurable by category. Adviser to confirm the final rule. (Q-014) | 2026-12-25 |
| D-037 | Shipping | Dispatch within 2 working days. Healtheasy pays pickup for valid returns. No temperature-controlled products at launch. (Q-015) | 2026-12-25 |
| D-038 | Design | Midnight Clinical direction: deep navy with teal accents. Green secondary accent for Ayurvedic and herbal sections. (Q-016) | 2026-12-25 |
| D-039 | Design | Temporary text logo during development. Owner supplies the final logo and real product photos before launch. (Q-017) | 2026-12-25 |
| D-040 | Roles | Staff see assigned records, Managers their team's, Admins all operations. Only the Superadmin changes permissions. 2FA is mandatory for Superadmin, Admin and Manager. (Q-018) | 2026-12-25 |
| D-041 | CRM | Release 1 leads: created by forms and business applications, duplicate check by phone and email, manual assignment, status, notes and a follow-up reminder. (Q-019) | 2026-12-25 |
| D-042 | Messages | Amazon SES for email, MSG91 for SMS. WhatsApp in Release 2. (Q-020) | 2026-12-25 |
| D-043 | Hosting | AWS Mumbai, managed database, daily backups, separate staging and production. Cloudinary for public images, private storage for business documents. Cost estimate before any sign-up. (Q-021) | 2026-12-25 |
| D-044 | Language | English at launch, built so Hindi can be added later. (Q-022) | 2026-12-25 |
| D-045 | Data | Start fresh. Products are imported from Excel or CSV. (Q-023) | 2026-12-25 |

## Provisional

| ID | Area | Assumption |
|---|---|---|
| P-001 | Market | India first, INR currency. |
| P-002 | Integrations | Indian payment, shipping and regulatory integrations. Providers and tax rules are not hardcoded. |

## Approved architecture and roadmap (2026-12-25)

| ID | Area | Decision | Reason |
|---|---|---|---|
| A-001 | API | Modular monolith, plus a background worker process from the same codebase. | Orders, stock and payments stay in one database transaction. Microservices would add cost without benefit at this stage. |
| A-002 | Repository | One Git repository with three isolated application folders and `docs/`. No application imports another's code. | Keeps D-010 independence while API changes and their consumers are reviewed together. |
| A-003 | API contract | OpenAPI specification generated from the API's validation schemas. Both frontends use a generated typed client. | Contract mismatches fail at build time. |
| A-004 | Sessions | Server-side sessions in secure HTTP-only cookies. Staff and customer identities are stored separately. | Sessions can be listed and revoked at once. A customer account can never become a staff account. |
| A-005 | Stock | Append-only stock ledger, timed checkout reservations, earliest-expiry-first batch allocation. | Prevents overselling and supports recall by batch. |
| A-006 | Tax and price | Tax rates carry effective dates. Orders store a snapshot of price, tax and product details. | Rate changes must not alter past invoices. |
| A-007 | Search | MySQL full-text search first, behind an interface that allows a dedicated engine later. | Avoids an extra service until the catalogue needs it. |
| A-008 | Versions | MySQL 8.4 LTS and a current Node.js LTS release, pinned in Phase 1. | MySQL 8.0 has reached end of life. |
| A-009 | Roadmap | Audit logging moves from Phase 7 to Phase 2. The notification engine moves to Phase 5. Phase 7 keeps the audit viewer and reports. | Audit logging is expensive to retrofit, and orders need confirmation emails. |
| A-010 | Design | Glass effects on navigation, overlays and hero areas. Solid surfaces behind tables, forms, prices, ingredients and warnings. | Implements D-007 without breaking D-009. |

## Approved with the requirements (2026-12-25)

Approved when the owner asked for Phase 1 to start.

| ID | Area | Decision | Reason |
|---|---|---|---|
| A-011 | Compliance | Exclude Ayurvedic products containing Schedule E(1) ingredients at launch. | Online sale needs a valid prescription, and there is no prescription workflow in scope. |
| A-012 | Refunds | A refund above the approval limit needs a different person from the requester. | Reduces fraud and mistakes. |
| A-013 | Invoicing | GST invoice is issued at dispatch, not at payment. | Orders cancelled before dispatch then need no credit note. Accountant to confirm. |
| A-014 | Pricing | An approved business pays the retail price where no wholesale price is set. | The product stays orderable without exposing a pricing gap. |
| A-015 | Support | Complaint tickets and customer data requests are part of Release 1. | Needed for consumer and privacy rules. Not in the original brief. |

## Technical defaults chosen in Phase 1

| ID | Area | Decision | Reason |
|---|---|---|---|
| A-016 | Versions | TypeScript 5.9, ESLint 9, Prisma 7 and jsdom 27 instead of the newest major versions. | The newest versions need a later Node.js than the installed 22.12, or are not yet supported by other tools in use. |
| A-017 | Local setup | Healtheasy's MySQL uses port 3307. | An existing MySQL 8.4 service on this computer uses 3306 and is left untouched. |
| A-018 | Worker | The background worker starts in Phase 3 with its first real job. | Avoids an empty process with nothing to test. |
| A-019 | API | Every route must declare who can call it. Protected routes are refused until login exists. | A forgotten permission becomes an error, not an open door. |

## Technical defaults chosen in Phase 2

| ID | Area | Decision | Reason |
|---|---|---|---|
| A-020 | Login | The browser talks only to its own website. The Next.js server passes the login on to the API and brings cookies back. | The session token is never readable by page scripts, and the API needs no public login cookie of its own. |
| A-021 | Sessions | Sessions, roles and business status are read from MySQL on every request, without a Redis cache. | Disabling an employee or suspending a business applies at once. The planned load does not need a cache. |
| A-022 | Sessions | Staff: 30 minutes idle, 12 hours at most. Customers: 14 days idle, 30 days at most. A sensitive change asks for a 2FA code if the last one is older than 10 minutes. | Shorter for accounts that can do more harm. |
| A-023 | Login | After five wrong passwords or codes the account waits 1, then 5, then 15 minutes. Unknown emails are treated the same way. | Slows guessing without revealing who has an account. |
| A-024 | Database | The API's rights are set table by table after each migration. `audit_logs`, `consents` and `organisation_reviews` can only be added to and read. | Requirement SEC-4, criterion 3. |
| A-025 | Messages, files | Until the provider accounts exist, emails, SMS and business documents are saved in `healthcare-api/.local`. The API refuses to start in production with these test adapters. | Phase 5 connects SES and MSG91. Private S3 storage comes with hosting. |
| A-026 | Browser safety | Every page allows only scripts marked for that one response. Pages are therefore rendered per request, while their data can still be cached. | Blocks injected scripts. The effect on storefront speed is measured in Phase 4. |
| A-027 | Privacy | Completing a deletion request replaces the person's details with an empty record. An owner of a live business must close it first. | Later tax records need something to point to. The adviser must confirm the retention rules (R-003). |
| A-028 | Roles | Changing an employee's role is limited to the Superadmin, like permissions and modules. An Admin chooses Manager or Staff only when inviting. | Protected rules 1 and 3. |
| A-029 | Catalogue | Only people who can approve a product may change one that is already on sale. Others prepare drafts. | A change to a live label or claim needs the same check as the first one. |
| A-030 | Pricing | Business prices come from the assigned list, then the default wholesale list, then the retail price without GST. | Completes A-014. |
| A-031 | Pricing | When several discounts fit, only the best one applies. Discounts are not added together. | Stops accidental selling below cost. |
| A-032 | Import | If any row of a product is wrong, that whole product is skipped. Prices in a file need the `pricing` update right. | No half-imported products, and import is not a way around permissions. |
| A-033 | Stock | When a product is in several categories, the strictest shelf life limit applies. | The safe choice for customers. |
| A-034 | Worker | Scheduled jobs are claimed in MySQL. No queue library is used yet. | Few jobs, and several workers can still run safely. Reviewed in Phase 5 with the outbox. |
| A-035 | Privacy | A consent record names the published policy version, such as `terms-4`. Before the first publication it is `draft-1`. | Shows exactly which text a customer accepted. |
| A-036 | CMS | Pages are built from fixed kinds of sections. There is no section for HTML or scripts. | Meets the CMS safety rule and keeps the design consistent. |
| A-037 | Enquiries | The contact, product question and feedback forms go to one Enquiries screen in the admin panel. In Phase 6 they become leads. | Staff can answer customers before the CRM exists. |
| A-038 | Reviews | Only a customer who received the product can review it. Nobody can write one until orders exist in Phase 5. Staff check every review before it is shown. | Keeps the "verified buyer" label true. |
| A-039 | Delivery | The PIN code check uses a test courier until Shiprocket is connected. If the courier does not answer, the page says that the date is confirmed later. | The product page must work without the courier. |
| A-040 | Privacy | Completing a deletion request also removes the person's wishlist, reviews, leads and newsletter sign-up. | They have no legal reason to be kept. |
| A-041 | Development | `npm run db:sample` adds products marked "Sample" to an empty local database. It refuses to run in production. | The store can be tried out before real products exist. |
| A-042 | Accounts | A new email address needs the current password, then a link sent to the new address, then the password again. The old address is told each time. | A stolen session or a mistyped address cannot take over an account. |
| A-043 | Businesses | Invitations end after 30 days. The owner sees every address they invited, with no sign of whether it has an account. A declined invitation stays in the list as open. | Nobody can use invitations to find out who is a customer. |

## Technical defaults chosen in Phase 5

| ID | Area | Decision | Reason |
|---|---|---|---|
| A-044 | Orders | An order has one payment and is sent as a whole, in one shipment. Delivery charges and limits are settings, not tables. | Covers the first release without half-sent and half-paid orders. Split shipments can be added later. |
| A-045 | Tax | The delivery charge takes the highest GST rate among the goods in the order and uses SAC 996812. The place of supply is the delivery state. Discounts lower the taxable value. | Delivery belongs to the goods. The accountant must confirm this. |
| A-046 | Numbers | Order numbers are random, such as `HE-7K3M-Q2XD`. Invoices run in order for each financial year: `HE/26-27/000001`, and credit notes `HC/26-27/000001`. | Order numbers do not reveal how much is sold. Tax documents need a continuous series. |
| A-047 | Invoices | The invoice is a page made for printing, with the browser's "Save as PDF". No PDF library is used. | One layout to maintain. Can be revisited if invoices must be attached to emails. |
| A-048 | Guests | A guest opens an order with a private link sent by email. "Find your order" sends the link again and never says whether an order exists. | No account needed, and order numbers cannot be used to look up strangers. |
| A-049 | Payments | Only a signed message from the provider marks an order as paid, or the worker asking the provider. The buyer's browser never does. A late payment confirms the order if the stock is still there, and is refunded otherwise. After a second payment or a wrong amount, staff are told to give it back in the provider's dashboard. | A changed browser request cannot create a paid order. |
| A-050 | Refunds | Refunds above the limit need a second person. The limit counts all refunds of an order together. A cancellation by the buyer before dispatch is refunded without approval. A refund the bank sends back is then paid by hand. | A large refund cannot be split into small ones. |
| A-051 | Refunds | Bank details for a manual refund are encrypted, shown only to people who may approve refunds, and deleted after payment. Each viewing is recorded. | Limits who sees bank details. |
| A-052 | Messages | Every message is saved with the change that causes it and sent by the worker. Five retries over about five hours, then staff see it as failed and can send it again. | A crash cannot lose a message. In rare cases one can arrive twice. |
| A-053 | Messages | SMS is sent only for confirmed, dispatched and refunded orders, and for codes. SMS texts carry no links. | Every SMS costs money and its text must be registered. |
| A-054 | Complaints | A complaint gets a number and two deadlines: 48 hours to acknowledge and one month to solve. A new reply from the customer opens it again. | Completes A-015. |
| A-055 | Settings | Figures that had no decision yet start at: quote needed for business orders above ₹50,000 before GST, refund approval above ₹2,000, stock held three days for a bank transfer, business delivery ₹100 for the first kilogram and ₹20 for each one after it. All can be changed in Settings. | The store must work before each value is decided. |
| A-056 | Privacy | A deletion request is refused while an order, return, refund or complaint is open. Afterwards orders and invoices keep the name and address on them, and carts, messages and complaints are removed. | Tax records stay complete (R-003). |
| A-057 | Leads | A person has one open lead. A new message, form or business application with the same email or phone joins it. After a lead is converted or lost, the next message starts a new one. | Staff see everything about a person in one place. |
| A-058 | Leads | The contact form also covers general enquiries. Staff add leads from calls, visits, referrals and events by hand. | One form less for visitors to choose from. Completes D-041. |
| A-059 | Leads | A lead has one open reminder, saved on the lead itself. The history is in one table that can only be added to. There are no separate tables for forms, sources or follow-ups. | Several reminders are planned for release 2. |
| A-060 | Leads | An approved business application converts its lead. Other leads are converted by staff and linked to a customer account with the same confirmed email or phone. A lead can also be converted without an account, for example after a sale by phone. | No customer record is made for someone who never registered. |
| A-061 | Leads | A newsletter sign-up makes a lead only if this is turned on in Settings. It starts turned off. | Subscribers did not ask to be contacted by sales. |
| A-062 | Customers | Staff can look up customers with their orders, leads and complaints, and block an account. They cannot edit personal details. | People change their own details, and every change is confirmed by email. |
| A-063 | Reports | Net sales are the invoices issued in the period minus the credit notes issued in it, with GST. An order counts as a sale when it is dispatched and invoiced. The orders report counts orders by the day they were placed. | The figures match the GST documents, so owner and accountant see the same numbers. |
| A-064 | Reports | Days are days in India. A report covers up to one year, by day for up to two months and by month above that. Without dates it shows the current month. | Matches how the business closes its books. |
| A-065 | Exports | Files are made at once, as CSV or Excel, with up to 20,000 rows and 60 files an hour for each employee. There is no queue for exports, so `export_jobs` is not needed. | Simple, and enough for the expected size. Longer periods are exported in parts. |
| A-066 | Audit | Only a Superadmin sees the internet address and browser of a Superadmin, and changes to a Superadmin's account. The audit log shows employees by name and customers by ID. | Protected rule 2 of the permission matrix. |
| A-067 | Privacy | Staff make a file with everything a person gave us or that belongs to them, and send it to the confirmed address. Notes by staff are not in it. | Completes the answer to a request for a copy (DPDP). |
| A-068 | Speed | Public catalogue and content answers are kept in the memory of each API process for 10 seconds, only for visitors who are not logged in. A change to a price or page can therefore take 10 seconds to appear in the store. Cart and checkout always read the current price and stock. | 100 people browsing: 95% of answers within 26 ms instead of 479 ms. |
| A-069 | Messages | Decisions about a business and answers to data requests are saved in the outbox with the decision, and tried again when sending fails. Codes, confirmation and reset links and invitations are still sent at once and not kept, because they are secret and short-lived. People ask for a new one. Refines A-052. | No decision is lost without a message, and no secret is stored as text. |
| A-070 | Businesses | An approver approves exactly what the page showed. If the application changed meanwhile, the approval is refused. | Nobody can swap a document at the last moment. |
| A-071 | Businesses | A suspended business can be closed for good. Its GSTIN becomes free, and its owner can then ask for deletion. The business record stays only if it has orders, without documents or contact. | Before, such an owner could never be deleted. |
| A-072 | Security | Changing the bank account for transfers needs a new two-factor code. | A stolen session must not redirect customers' money. |
| A-073 | Privacy | Ended logins, used codes and unconfirmed newsletter sign-ups are deleted after 30 days, failed messages after 90 days. | Nothing personal is kept without a reason. |
| A-074 | Payments | A payment that arrives after its order expired is also refunded when the coupon was used up meanwhile. Refines A-049. | The coupon limit holds. |
| A-075 | Orders | The email about a cancellation by the buyer has a fixed reason. An unconfirmed guest gets none. | Strangers could otherwise send their own text from our address. |
| A-076 | CMS | The page editor offers many kinds of sections and a few fixed looks, but no free HTML, colours or styles. | Pages keep the design, the contrast and the protection against scripts (CMS criterion 4). |
| A-077 | CMS | Search engine settings belong to a version. They go live, are scheduled and are restored together with the content. | Someone who can only write drafts cannot take a public page out of Google. |
| A-078 | CMS | Pasted structured data is checked, read and written out again. An entry of the same kind replaces the automatic one. | Pasted text never reaches the page as it is, and nothing is described twice. |
| A-079 | CMS | The live preview is the real store page inside the admin panel. Unsaved text is kept in Redis for an hour. Only the preview address may be framed, and only by the admin panel. | The preview cannot differ from the website, and no other page can be framed. |
| A-080 | CMS | Share buttons are plain links. | No other company sees a visitor before the visitor shares. |
| A-081 | Catalogue | The product pages follow the layout of the owner's example, in our own colours. The MRP, GST, stock, net quantity and label details stay. | The example comes from a shop in another country; Indian rules ask for these details. |
| A-082 | Catalogue | "Add to cart" on a card is only for a product with one option. | Nobody gets a size they did not choose. |

## Open questions

### Details needed from the owner (no default possible)

| ID | Question | Needed by |
|---|---|---|
| Q-002a | Status of GST, FSSAI and AYUSH-related licences: held, applied for or not yet? | Before launch (launch blocker) |
| Q-005a | Target launch month. | Before the schedule is dated |
| Q-006a | Is there an existing payment provider account? The store runs with test payments until there is one. | Before launch; apply early |
| Q-009a | Dispatch state (set it in the admin panel under Settings), accounting software, and whether e-invoicing applies (confirm with accountant). | Before the first real invoice |
| Q-010a | Confirm or change the starting values in A-055, above all the refund approval limit. | Before launch |
| Q-011a | Accountant: confirm the GST treatment of delivery (A-045), issuing the invoice at dispatch, and whether the printed invoice needs a signature. | Before the first real invoice |

## Risks and blockers

| ID | Item | Status |
|---|---|---|
| R-001 | The project folder is inside OneDrive. Syncing can lock or corrupt dependency folders and Git data. Moved to `C:\Projects\healtheasy`. | Closed |
| R-002 | Docker is not installed on the development machine. Installed: version 4.103.0. | Closed |
| R-003 | Regulatory classification, labelling and claims need review by a qualified adviser before launch. | Open |
| R-004 | Licence status is unconfirmed. Development can proceed, but the store must not go live without the required licences. | Open |
| R-005 | SMS sender ID and templates, and the payment provider account, need external approval that can take time. | Open |
| R-006 | Node.js 22.12 is an older release and blocks newer tool versions. Everything passes on the current LTS 26.15.1, and the automatic checks use it. The development computer still has 22.12: install 26 there too. | Open |
| R-007 | This computer has 8 GB of memory. Local containers are limited, and builds run one at a time. | Open |
