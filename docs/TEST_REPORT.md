# Healtheasy: Test Report for Release 1

Phase 8, 2026-12-26. It checks the [requirements](REQUIREMENTS.md), sections 1 to 11. Phase 8 is accepted when every Release 1 criterion has evidence and no critical or high problem is open.

**How to read it.** For each line the code and the test were read, to see whether the test really proves the sentence.

- **Proven**: an automated test fails if the sentence stops being true.
- **Partly**: a part has no test, or an exception applies.
- **Not proven**: no evidence, or the requirement is not met.
- **Waiting**: needs a provider account or an answer from the owner. The code uses a test version of the provider until then.
- Measurements and browser journeys are described at the end, under "Measured on the finished version".

Tests are named as *file*: "name". Files without a folder are in `healthcare-api/tests/integration`; *unit* is `healthcare-api/tests/unit`; *store* is `healthcare-storefront/tests`; *admin* is `healthcare-admin-panel/tests`. The complete set was run on the finished version: see [All tests](#all-tests).

## Result

Of 61 acceptance criteria for Release 1:

| Proven | Partly | Not proven | Waiting |
|---|---|---|---|
| 57 | 3 | 0 | 1 |

| Open | Why | Weight |
|---|---|---|
| Section 10, criteria 1 and 3; section 11, criterion 1 | Small exceptions, explained in the tables below | Low |
| UX-3 | The texts of both websites stand in the code; nothing is prepared for a second language | Medium, owner decides |
| Real server, real photos | Speed was measured on the development computer with small sample photos. Repeat on staging | Before launch |
| Section 5, criterion 6; CHK-4, ORD-2, NOT-2 | Live providers are not connected. Production cannot start without them | Blocks launch |
| SEC-4 | The project brief with the list of actions is not in the repository, so the list could not be compared | Low |

## 1. Customers and business accounts

| | Result | Evidence |
|---|---|---|
| CUS-1 | Proven; SMS waiting | customers: "creates an account that works only after the link and password are both given", "verifies a phone, and asks again when the number changes" |
| CUS-2 | Proven | customers: "lists devices and ends only the customer's own", "keeps exactly one default and hides addresses from other customers"; wishlist: "belongs to one customer only"; checkout: "stays closed to other customers when a customer placed it"; returns |
| CUS-3 | Proven | customers: "covers setup, login with a code, single use, recovery codes and turning it off" |
| CUS-4 | Proven | checkout: "opens only with the key from its link", "cannot use cash on delivery, and a retail buyer cannot use a bank transfer"; quotes: "is for approved businesses, with products and quantities we sell" |
| CUS-5 | Proven | business-applications: "is saved once, with the GSTIN checked and the owner recorded"; organisation-review: "approves, suspends and brings back a business, with history and emails"; acceptance: "show business prices in lists, cart and checkout from approval until suspension, and never before" (includes a request for more information) |
| CUS-6 | Proven | business-applications: "join only when they accept, and lose access when removed or when the business is suspended" |
| 1. No wholesale prices for others | Proven | storefront: "gives business prices to an approved business only, on every address"; cart and checkout in acceptance: "show business prices in lists, cart and checkout from approval until suspension, and never before" |
| 2. Suspension works on the next request | Proven | The same acceptance test, with the admin route and an open login |
| 3. Password reset ends sessions | Proven | customers: "resets with a single-use link, ends every session and confirms the email" |
| 4. Failed logins are slowed, blocked, recorded | Proven | customers: "blocks after five mistakes, even with the right password, and records them"; staff-login: "gives the same answer for a wrong password and an unknown email, blocks both, and records it"; acceptance: "can be used again when the block after too many mistakes is over" |
| 5. One GSTIN, one approved business | Proven | organisation-review: "never approves two businesses with one GSTIN, even at the same moment" |
| 6. Business documents | Proven | organisation-review: "opens documents only through a short-lived personal link"; access: "shows Staff their own, Managers their team's and unassigned, Admins everything" |

## 2. Catalogue and compliance

| | Result | Evidence |
|---|---|---|
| CAT-1 | Proven | catalogue: "finds products by part of a word, by brand, and by a parent category"; acceptance: "marks brands as own or third-party, and lets variants differ in attributes" |
| CAT-2 | Proven | storefront: "combines filters, and each count is what choosing it gives", "orders by the price each buyer is shown, with lists, breaks and discounts" |
| CAT-3 | Proven | acceptance: "shows buyers what the law asks for on a product page" (what the API sends; the page itself is in the browser check) |
| CAT-4 | Proven | acceptance: "does not publish a %s product before its own list of details is complete", for all four classes. Whether the lists are right is for the adviser (R-003) |
| CAT-5 | Proven | catalogue: "takes a draft to the store only when everything is there and someone approves it", "removes an archived product from the store and keeps its record" |
| CAT-6 | Proven | catalogue: "changes nothing until the mistakes are fixed or skipped by choice", "reads Excel files, and refuses files that are not spreadsheets" |
| CAT-7 | Proven | reviews: "is only for someone who has received that product", "shows and counts approved reviews only, without personal details" |
| 1. Nothing missing | Proven | catalogue: "takes a draft to the store only when everything is there and someone approves it"; acceptance: the four classes above |
| 2. Approval by the right person | Proven | catalogue: "takes a draft to the store only when everything is there and someone approves it" |
| 3. SKU and barcode unique in the database | Proven | acceptance: "cannot hold one SKU or barcode twice, even when the application is bypassed" |
| 4. Not above the MRP | Proven | pricing: "refuses breaks in the wrong order and a retail price above any MRP on sale"; catalogue: "keeps SKU and barcode unique, and the MRP at or above the price"; stock: "refuses wrong dates, a repeated number and an MRP below the selling price" |
| 5. Archived product in past orders | Proven | acceptance: "keeps a product in past orders after it was archived" |
| 6. Import with errors | Proven | catalogue: "changes nothing until the mistakes are fixed or skipped by choice" |
| 7. Schedule E(1) | Proven | catalogue: "takes a draft to the store only when everything is there and someone approves it", "keeps a published product complete, and limits changes to people who can approve" |

Note: a document that expires after a product was published neither removes the product nor tells anybody. No criterion asks for it; the adviser should say whether it is needed.

## 3. Pricing

| | Result | Evidence |
|---|---|---|
| PRC-1 | Proven | pricing: "uses the list of the business, then the wholesale list, then the retail price without GST" |
| PRC-2 | Proven | pricing: "uses the highest quantity break that applies"; checkout: "follow the smallest quantity and the multiple" |
| PRC-3 | Proven | pricing: "gives the best live discount for a category and its subcategories, and does not add them up", "checks the order amount, the dates and the largest saving" |
| PRC-4 | Proven | pricing: "changes a rate from a future date and keeps the earlier one" |
| 1. The API calculates | Proven | checkout: "refuses a total that is not the real one, and saves nothing", "never shows a cart to someone else, and uses no price from the request" |
| 2. GST in retail and business prices | Proven | checkout: "are not sent before the bank transfer is confirmed, and one transfer pays one order"; store cart: "says that GST is included for retail", "adds GST for a business, and shows the coupon and free delivery" |
| 3. Minimum quantity | Proven | checkout: "follow the smallest quantity and the multiple" |
| 4. Old orders keep their prices | Proven | acceptance: "a new price or GST rate changes neither an open order nor its invoice"; fulfilment: "the application cannot change or delete an invoice" |
| 5. Coupon limit | Proven | pricing: "never goes over its limits when many people use it at once"; checkout: "keeps a coupon within its limit, and gives the use back when an order is cancelled" |

## 4. Stock and batches

| | Result | Evidence |
|---|---|---|
| INV-1 | Proven | stock: "records who received a batch, and works out its last selling day" |
| INV-2 | Proven | The same test; database: "lets the API add and read %s, but never change or delete" (stock movements) |
| INV-3 | Proven | stock: "takes the earliest expiry first and skips batches that may not be sold" |
| INV-4 | Proven | stock: "applies new shelf life limits to existing batches"; unit catalogue: "uses the parent's limits, and the strictest of several categories" |
| INV-5 | Partly | stock: "lists products that are running low"; reports: "near expiry lists batches with units, and expired ones on their own". The near-expiry list on the Stock page itself has no test |
| INV-6 | Proven | fulfilment: "a recall lists the orders that were sent the batch and those that still wait"; names and contacts in acceptance: "a batch that came too close to its expiry date, or was recalled, after the order cannot be sent" |
| 1. 50 buyers, 10 units | Proven | stock: "sells exactly 10 units when 50 buyers want the last 10" (holding stock); checkout: "sells the last unit once" (whole order) |
| 2. Stock equals its movements | Proven | stock: "reports a quantity that does not match its history, and runs once however many workers there are" |
| 3. Expired reservation | Proven | stock: "returns stock when a reservation expires, once only"; checkout: "closes an unpaid order and gives its stock back" |
| 4. Blocked, expired, near expiry | Proven | stock: "takes the earliest expiry first and skips batches that may not be sold"; fulfilment: "does not send a batch that was blocked after the order, until other batches are chosen"; acceptance: "a batch that came too close to its expiry date, or was recalled, after the order cannot be sent" |
| 5. Returned goods | Proven | returns: "puts sellable units back in the batches that were sent, and refunds once" |

## 5. Cart, checkout and payments

| | Result | Evidence |
|---|---|---|
| CHK-1 | Proven | checkout: "keeps a guest's cart by cookie and joins it to the account after login without doubling" |
| CHK-2 | Proven; Shiprocket waiting | leads-store: "answers for a PIN code, and does not guess when the delivery company is down"; checkout: "refuses places the courier does not reach" |
| CHK-3 | Proven | unit orders: "charges delivery by the owner's rules"; quotes: "needs a delivery charge and a day from today on, and keeps to the MRP" |
| CHK-4 | Waiting | Razorpay. The payment window is not built |
| CHK-5 | Proven; MSG91 waiting | checkout: "needs the code from the phone, and stops guessing", "is refused above the limit" |
| CHK-6 | Proven | checkout: "are not sent before the bank transfer is confirmed, and one transfer pays one order" |
| CHK-7 | Proven | checkout: "need a quote above the limit"; quotes: "gives one order at the agreed prices, however often it is clicked" |
| 1. One order, one charge | Proven with the test provider | checkout: "makes one order when Place order is pressed twice at once, and again later", "makes one order when two tabs send the same cart". Repeat with Razorpay on staging |
| 2. Only a signed confirmation | Proven with the test provider | checkout: "counts only the provider's signed message", "refuses a signed message whose contents were changed" |
| 3. Repeated message | Proven | checkout: "handles a repeated message once, even many at the same time" |
| 4. Late payment | Proven | checkout: "fulfils a late payment when there is stock, and tells staff", "refunds a late payment when the products are gone" |
| 5. Unpaid business order | Proven | checkout: "are not sent before the bank transfer is confirmed, and one transfer pays one order"; acceptance: "of a business are not sent before the online payment arrived" |
| 6. No card details | Waiting | No form or route asks for a card today. Check again when the Razorpay window is built |

## 6. Orders, shipping, returns and refunds

| | Result | Evidence |
|---|---|---|
| ORD-1 | Proven | acceptance: "can be found, filtered and given notes by staff"; fulfilment: "staff see their own, managers their team's and unassigned ones, and nobody changes others" |
| ORD-2 | Proven by hand; Shiprocket waiting | acceptance: "can go with a courier that staff booked by hand"; with the test courier, fulfilment: "move the order, once, and only with the right signature" |
| ORD-3 | Proven | fulfilment: "takes the stock out, writes the invoice and tells the buyer, once", "credit notes for parts add up to exactly the invoice, tax included" |
| ORD-4 | Proven | fulfilment: "cancelling a paid order gives the stock back and starts the refund" |
| ORD-5 | Proven | returns: "needs a real photo of this order, taken before the last day", "ends at midnight in India" |
| ORD-6 | Proven; Razorpay waiting | fulfilment: "of a cash order are paid by hand, and the bank details disappear afterwards"; checkout: "sends a refund once, even with two workers, and tries again after a failure" |
| ORD-7 | Proven; accountant waiting | exports: "of invoices is the same as CSV and as Excel, and equals the invoice". Which program reads the file is not known yet |
| 1. Only permitted steps | Proven | fulfilment: "allows only permitted steps"; acceptance: "refuse every step that does not fit their status" |
| 2. Cancelling a paid order | Proven | fulfilment: "cancelling a paid order gives the stock back and starts the refund" |
| 3. Invoice numbers | Proven | fulfilment: "gives every invoice the next number, also when many are sent at once and one of them fails"; unit orders: "starts the financial year in April". The first invoice of a second year was not tried |
| 4. Refunds up to the amount paid | Proven | fulfilment: "never go above what was paid, also when two people ask at once", "the database itself refuses more than was paid" |
| 5. A second person approves | Proven | fulfilment: "above the limit wait for a different person, and cannot be split to stay below it"; acceptance: "send no money back while a refund waits for approval" |
| 6. CGST, SGST, IGST | Proven | fulfilment: "splits GST by the place of supply: CGST and SGST inside the state, IGST outside" |

## 7. CMS

| | Result | Evidence |
|---|---|---|
| CMS-1 | Proven | cms: "shows what is live, and lets only publishers change it"; acceptance: "shows a new home page, menu, FAQ and popup without a deployment" |
| CMS-2 | Proven | cms: "shows visitors only what was published, and can go back to an earlier version"; FAQs in the acceptance test above |
| CMS-3 | Partly; Cloudinary waiting | cms: "sends visitors on after an address changes, and never in a circle". No test reads the search title and description of a page |
| CMS-4 | Proven | cms: "shows visitors only what was published, and can go back to an earlier version", "publishes a scheduled version when its time comes, and not after it was cancelled" |
| CMS-5 | Proven | cms: "adds an address only after it was confirmed, and gives nothing away"; popup in the acceptance test above; store content: "stays closed once closed, until there is a new one" |
| 1. Live within one minute | Proven | acceptance: "shows a new home page, menu, FAQ and popup without a deployment" (the API has it at once); store catalogue: "are asked for again after 30 seconds, and failures are not kept" (menus, banners and popup). Pages are not stored between visits |
| 2. Drafts are private | Proven | cms: "previews a draft only through its own link", "shows visitors only what was published, and can go back to an earlier version" |
| 3. Scheduled within one minute | Proven | cms: "publishes a scheduled version when its time comes, and not after it was cancelled". The worker looks every 20 seconds; that number was read in the code, not timed |
| 4. Safe blocks only | Proven | cms: "accepts only safe blocks and links"; unit catalogue: "has no block that accepts HTML"; store content: "shows bold words and safe links, and nothing else" |

## 8. Leads and CRM

| | Result | Evidence |
|---|---|---|
| CRM-1 | Proven | leads-store: "makes a lead of a message, and takes one about a product only while it is on sale", "joins the applicant's lead, and approval wins it" |
| CRM-2 | Proven | leads-admin: "finds leads by text, state and reminder", "is given only to someone who may have it, and tells them each time" |
| CRM-3 | Proven | leads-admin: "needs a reason for a lost lead, drops its reminder and can open it again", "keeps every note and status in the history" |
| CRM-4 | Proven | leads-admin: "has one open reminder, which a new one replaces" |
| CRM-5 | Proven | leads-admin: "links the one account that matches and keeps the history", "offers approved businesses of that person or with that phone, and links the chosen one" |
| 1. Saved when email fails | Proven | acceptance: "an enquiry is kept when the email cannot be sent" |
| 2. Same phone or email | Proven | leads-store: "joins the open lead of the same email or phone, and keeps what staff corrected"; leads-admin: "warns about an open lead with the same email or phone, but not about a closed one" |
| 3. A colleague's lead | Proven | leads-admin: "keeps a colleague's lead out of reach for every route, also with its address" |
| 4. Conversion | Proven | leads-admin: "links the one account that matches and keeps the history" |
| 5. Newsletter only | Proven | leads-store: "makes a lead only when the setting is on, and only once" |

## 9. Employees, security and audit

| | Result | Evidence |
|---|---|---|
| SEC-1 | Proven | access: one test for every admin route with every role |
| SEC-2 | Proven | access: "asks people to set up 2FA as soon as their role needs it" |
| SEC-3 | Proven | access: "removes 2FA only with a reason and a recent code, and forces a new setup" |
| SEC-4 | Partly | audit-log: "offers every area that the code writes"; access: "saves nothing when the audit record cannot be saved". The brief with the list is not in the repository, so nobody can say from here that the list is complete |
| 1. Every admin route refuses | Proven | access: one test for every admin route with every role. A new route is included by itself; unit routes: "refuses to register a public admin route" |
| 2. 2FA before the admin panel | Proven | staff-login: "makes a required role set up 2FA first, then gives single-use recovery codes" |
| 3. Audit records cannot be changed | Proven | database: "lets the API add and read %s, but never change or delete" (audit records) |
| 4. TOTP secrets and recovery codes | Proven | staff-login: "makes a required role set up 2FA first, then gives single-use recovery codes", "keeps passwords, codes and tokens out of logs, the database and audit records"; unit security: "decrypts only for the same owner and detects changes" |
| 5. No secrets in logs | Proven | staff-login: the same test; customers: "hold no passwords, tokens or emails from these tests"; acceptance: "the log and the audit history hold no codes, links or signatures". Repeat with the live providers |
| 6. Disabling ends sessions | Proven | access: "ends every session at once when an account is disabled" |
| 7. Last Superadmin | Proven | access: "always keeps one active Superadmin, even when two disable each other together" |

## 10. Notifications and reports

| | Result | Evidence |
|---|---|---|
| NOT-1 | Proven | notifications: "gives a guest a link with a key, a customer a link to the account and the team a link to the admin panel"; organisation-review: "approves, suspends and brings back a business, with history and emails"; leads-store: "reach the owner once when they are due, and again after the reminder was moved" |
| NOT-2 | Waiting | Amazon SES and MSG91. Editable texts are proven: notifications: "lets admins change, switch off and reset a text, and refuses unknown placeholders" |
| REP-1 | Proven | reports: "equal the invoices minus the credit notes, in the figures, the chart and every table", "stock shows the movements of the period and the units there are now", "refunds separate what was asked for from what was paid", "leads count new ones by day in India, and conversions by the day they happened" |
| REP-2 | Proven | exports: "has a route for every list, and refuses a role without the export right"; audit-log: "lets a Superadmin read and download, an Admin read, and nobody else anything" |
| 1. Never twice | Partly | notifications: "saves and sends an event once, however often and however parallel it runs". Accepted exception (A-052): if the worker stops between sending and saving, one message can arrive twice |
| 2. Tried again, then shown to staff | Proven | notifications: "is tried again later and later, then shown to staff, without stopping the others"; organisation-review: "keeps a decision when the email cannot be sent, and tries again". Codes, links and invitations are sent at once and not kept, on purpose (A-069): the person asks for a new one |
| 3. Marketing only with consent | Partly | cms: "adds an address only after it was confirmed, and gives nothing away". Release 1 sends no marketing messages. Emails about orders and accounts have no unsubscribe link, so "every email" is met only if it means every marketing email |
| 4. Report totals | Proven | reports: "equal the invoices minus the credit notes, in the figures, the chart and every table" |
| 5. Exports are recorded | Proven | exports: "is recorded with the list, the days and the number of rows"; reports: "the files hold the numbers of the page, and are in the audit log"; data-copy: "records every file, without personal details in the log or the name of the file" |

## 11. Design and quality

| | Result | Evidence |
|---|---|---|
| UX-1 | Partly | `scripts/check-design.mjs` checks the colours; store product-card: "states in words when a product is out of stock or herbal". The look was approved by the owner from screenshots |
| UX-2 | Proven | store theme-and-button: "starts dark, switches to light and remembers the choice" |
| UX-3 | Not proven | English is there. The texts stand directly in the pages of both websites, without a place for a second language. This also concerns D-044 |
| 1. WCAG 2.2 AA | Partly | No violation in the scan of all pages in both themes, and the purchase works with the keyboard alone: see [Accessibility](#accessibility). Nobody has tried it with a screen reader yet |
| 2. Solid instead of glass | Proven | Checked in the browser on both websites: with reduced transparency or more contrast the glass becomes solid, and with reduced motion nothing moves |
| 3. Phone speed | Proven | At most 1.5 seconds: see [Phone speed](#phone-speed) |
| 4. 95% within 300 ms | Proven | 26 ms: see [Load test](#load-test) |
| 5. Restore from backup | Proven | 99 tables identical: see [Backup and restore](#backup-and-restore) |

## Measured on the finished version

All measurements were made on 2026-12-26 on the development computer (Windows 11, 8 GB of memory), with production builds and a separate database: 300 products, 100,000 orders and 400,000 audit entries.

### All tests

| Set | Result |
|---|---|
| API integration tests, in random order, on Node.js 22.12 and again on 26.15 | 552 of 552 |
| Unit and component tests, types, lint and contrast, all three apps | All passed: 353 tests (API 106, store 113, admin panel 134) |
| Production builds | All three, on both Node.js versions |

### Full journeys in a browser

Run in Microsoft Edge against the production builds. All passed.

| Journey | Covers |
|---|---|
| Guest | Cart, wrong details, online payment, email link, dispatch, CGST and SGST invoice, delivery, return with photo, refund approved by a second person, credit note |
| Customer | Login during checkout, cash on delivery with a phone code, cancellation, order link when logged out |
| Business | Bank transfer, IGST invoice, refund above the limit, quote from request to payment |
| Business account | Approval, refusal of an approval from an outdated page, suspension, closing for good |
| Complaints and leads | Answer by email link, one lead per person, assignment, reminder, conversion, blocking a customer |
| Reports | Every report and list opened and downloaded, audit log, a file with a person's data |
| Phone, 360 px | The whole purchase without JavaScript; main admin and account pages |
| When things go wrong | Lost connection keeps the typed text, Back after logout shows nothing, a removed cart line keeps the focus, a popup fits at 400% zoom |

Payments, courier, email and SMS used the test versions.

### Accessibility

The axe scanner checked every page of the store and the admin panel, one page of each kind, in the dark and light theme and with closed parts opened: more than 230 scans, no violation of WCAG 2.2 A or AA. No page is too wide at 320 px. The purchase works with the keyboard alone, every step shows the focus, and the sticky header never hides it.

A scanner finds only part of all problems. Not done: a check with a screen reader.

### Phone speed

Largest Contentful Paint, middle of five first visits, phone screen, processor slowed down four times. The limit is 2.5 seconds.

| Page | 4G (9 Mbit/s) | Slow 4G (1.6 Mbit/s) |
|---|---|---|
| Home | 0.7 s | 0.8 s |
| Product list | 1.1 s | 1.2 s |
| Product | 1.1 s | 1.5 s |

The sample photos are only 4 KB. Real photos are larger, so measure again with them.

### Load test

`node scripts/load-test.mjs`: 100 people open catalogue pages, each about one per second, with one API process.

| | 95% of answers within |
|---|---|
| Before this phase | 667 ms, too slow |
| After fewer database queries | 479 ms, too slow |
| With public answers kept for 10 seconds (A-068) | **26 ms** |

People who are logged in always get a fresh answer. One process manages about 100 of those a second, so production should run several.

### Backup and restore

`node scripts/check-restore.mjs`: the backup took 3 seconds (15 MB) and the restore 38 seconds. All 99 tables were identical in structure and content. Point-in-time recovery belongs to the hosting and is rehearsed on staging.

### Dependencies

`npm audit` finds no known vulnerability in the three apps. Node.js 22.12 on the development computer is old and misses security updates. Everything passes on the current long-term version 26.15.1, which the automatic checks now use (R-006).

### Security review findings

Four reviews: login, permissions and personal data; money and stock; the store; the admin panel. No critical problem. Every high and medium problem is fixed, with a test wherever a test can show it.

| Weight | Problem | Now |
|---|---|---|
| High | A prepared Excel file could use up all memory of the API | Refused before it is unpacked |
| High | Someone removed from a business could still open and cancel its orders | Access ends with the membership |
| Medium | Many password or code guesses at the same moment passed the limit | Counted before the check |
| Medium | A deletion request left data of rejected businesses, and removed messages of other people | Removes exactly what belongs to the person |
| Medium | Messages about business decisions and data requests were lost when sending failed | Saved and tried again (A-069) |
| Medium | An applicant could change documents while someone approved them | The approval is refused (A-070) |
| Medium | The bank account for transfers could be changed with a stolen session | Needs a new two-factor code (A-072) |
| Medium | Late payments, late courier messages and repeated refunds could leave an order in a wrong state (8 cases) | Each case has a test |
| Medium | Logging out kept data in the browser when the API was down | Always cleared |
| Medium | A lost connection or a large file removed everything typed in a form | The text stays and the problem is explained |
| Medium | In the admin panel, saving a form could silently undo a colleague's change or remove choices (6 cases) | Only what was changed is saved |
| Medium | One click deleted a banner, question or discount for good | A second step |

### Known and accepted for now

| Weight | What | Suggestion |
|---|---|---|
| Owner decides | A discount with a fixed amount larger than the price sells the product for 1 paisa | The same limit as for percentages: at most 90% |
| Owner decides | Nothing warns before a product document expires | Add a reminder after launch |
| Low | Menus, prices, banners, questions and settings have no version check, so an old page can overwrite a newer change. The audit log shows both | After launch |
| Low | Without JavaScript, the "page not found" page is empty | Limit of the framework |
| Low | Limits per internet address do not group IPv6 addresses | Together with the hosting |
| Low | Accounts that were never confirmed are not removed | After launch |
| Low | Files of deleted product documents stay in the storage | After launch |
