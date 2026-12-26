# Healtheasy: Project Status

Updated 2026-12-26. Current phase: **8, Hardening**, approved by the owner on 2026-12-26. Next: Phase 9, Launch.

Labels: **Implemented** (written, not fully tested), **Tested** (automated or recorded checks pass), **Mocked** (uses a stand-in), **Pending integration** (waiting for another part or provider), **Production verified** (confirmed live), **Not started**.

Nothing is production verified yet.

## Phase 1: Foundation

| ID | Task | Status | Evidence |
|---|---|---|---|
| P1-01 | Move the project out of OneDrive, create the Git repository | Tested | Copy compared file by file |
| P1-02 | Phase plan, API contracts, tracker | Implemented | `docs/` |
| P1-03 | API core: configuration, logging, errors, request IDs | Tested | API unit tests |
| P1-04 | Route access declarations, refused by default | Tested | API unit tests |
| P1-05 | Health and readiness, including a database outage | Tested | Unit tests, and a live run with MySQL stopped and restarted |
| P1-06 | Generated OpenAPI file and typed clients | Tested | Test fails if the file is out of date |
| P1-07 | Local MySQL 8.4 and Redis, separate accounts | Tested | Integration tests |
| P1-08 | First migration | Tested | Applied to an empty MySQL 8.4 database |
| P1-09 | Design tokens for both themes | Tested | 64 colour pairs meet WCAG AA targets |
| P1-10 | Storefront shell and core components | Tested | Component tests, screenshots |
| P1-11 | Admin shell with live system status | Tested | Component tests, live run |
| P1-12 | Automated checks on GitHub | Tested | Passed for pull request 1 and for `main` at https://github.com/SumeshPatva97/Healthcare (public). They run on pull requests and on `main`. |

The owner approved the design on 2026-12-25.

## Phase 2: Database, login, roles and audit

| ID | Task | Status | Evidence |
|---|---|---|---|
| P2-01 | Staff, role, permission, session and audit tables, with table-level grants | Tested | Migration applied to an empty database on every integration run; grant tests |
| P2-02 | Audit writer that saves with the change itself | Tested | Integration tests, including a failed audit write |
| P2-03 | Staff login, sessions, lockout and rate limits | Tested | Integration tests, browser journey |
| P2-04 | 2FA setup, login step, recovery codes and reset | Tested | RFC 6238 values, integration tests, browser journey |
| P2-05 | Permission engine with scope, and the all-routes permission test | Tested | Every admin route against every role, with and without modules |
| P2-06 | Admin screens: login, 2FA, employees, permission matrix | Tested | Component tests, browser journey on the production build |
| P2-07 | Customer registration, login, verification and reset | Tested; email and SMS Mocked | Integration tests, browser journey |
| P2-08 | Business applications, documents and approval | Tested; file storage Mocked | Integration tests, browser journey across both websites |
| P2-09 | Consent records and customer data requests | Tested | Integration tests, browser journey |
| P2-10 | CSRF protection and content security policy | Tested | Integration tests; no blocked scripts in the browser journeys |

Mocked parts save messages and documents in `healthcare-api/.local` until the providers are connected (A-025).

The owner approved Phase 2 on 2026-12-25.

## Phase 3: Catalogue, stock, pricing and CMS

| ID | Task | Status | Evidence |
|---|---|---|---|
| P3-01 | Tables, limits and rights for catalogue, pricing, stock and content | Tested | Migration applied to an empty database on every integration run |
| P3-02 | Products, variants, classification rules and the publish gate | Tested | Integration tests, browser journey |
| P3-03 | Excel and CSV import with a check before saving | Tested | Integration tests; the browser check covers the template and the file check |
| P3-04 | Price lists, quantity prices, discounts, coupons and GST rates | Tested | Integration tests, browser journey |
| P3-05 | Batches, movements, reservations, blocking and recalls | Tested | Integration tests, including 50 buyers for 10 units; browser journey |
| P3-06 | Pages with drafts, preview, versions and scheduled publishing | Tested | Integration tests, browser journey |
| P3-07 | Menus, banners, popups, questions, redirects and newsletter sign-up | Tested; email Mocked | Integration tests, browser journey |
| P3-08 | Media library and product images | Tested; Cloudinary Mocked | Integration tests, browser journey |
| P3-09 | Worker for scheduled pages, expired reservations and stock checks | Tested | Integration tests; the worker published a scheduled article in the browser journey |
| P3-10 | Published pages, menus and popups on the store website | Tested | Component tests, browser journey, phone width |

The owner approved Phase 3 on 2026-12-25.

## Phase 4: Storefront

| ID | Task | Status | Evidence |
|---|---|---|---|
| P4-01 | Product list, categories, search, filters and sorting | Tested | Integration tests, browser journey, phone width |
| P4-02 | Product page with options, prices, stock and label details | Tested | Integration tests, browser journey, also without JavaScript |
| P4-03 | Business prices on the store, never shown to anyone else | Tested | Integration tests, browser journey |
| P4-04 | Wishlist | Tested | Integration tests, browser journey |
| P4-05 | Product reviews, checked by staff | Tested | Integration tests, also for writing one after delivery; browser journey with a review placed in the database |
| P4-06 | Contact, product question and feedback forms, with an Enquiries screen (leads since Phase 6) | Tested | Integration tests, browser journey |
| P4-07 | PIN code check | Tested; courier Mocked | Integration tests, browser journey |
| P4-08 | Email change, deleting documents, cancelling invitations | Tested; email Mocked | Integration tests, browser journey |
| P4-09 | Sitemap, robots file, canonical addresses and structured data | Tested | Component tests, browser journey |
| P4-10 | Speed with 100 people browsing | Tested on the development computer | Catalogue API, 300 products: 95% of requests within 160 ms when each person opens a page every second |

Without any pause between requests, 100 at a time take about 1.2 seconds each on the development computer. Phase 8 made this much faster. Measure again on the real server before launch.

Known gaps, to be closed in later phases:

| Gap | Planned for |
|---|---|
| The terms and privacy policy have pages, but no final text. Until they are published, consent is saved as version `draft-1`. | Owner and adviser, before launch |
| Browser journeys were run with scripts by hand and are not part of the automated checks. | After launch |

## Phase 5: Checkout, payments and fulfilment

| ID | Task | Status | Evidence |
|---|---|---|---|
| P5-01 | Cart and checkout for guests, customers and businesses | Tested | Integration tests, browser journeys, also on a 360 px screen without JavaScript |
| P5-02 | Online payment | Tested; provider Mocked, Razorpay Pending integration | Integration tests with repeated, forged, late and double payments; browser journey |
| P5-03 | Cash on delivery confirmed by a phone code | Tested; SMS Mocked | Integration tests, browser journey |
| P5-04 | Bank transfer for businesses, confirmed by staff | Tested | Integration tests, browser journey |
| P5-05 | Quotes for large business orders | Tested | Integration tests, browser journey |
| P5-06 | Dispatch by batch, tracking and delivery | Tested; courier Mocked, Shiprocket Pending integration | Integration tests, browser journey |
| P5-07 | GST invoices, credit notes, packing slip, CSV export | Tested; format to be confirmed by the accountant | Unit and integration tests, browser journey |
| P5-08 | Cancellations, returns with photos, and refunds with a second approver | Tested | Integration tests, browser journeys |
| P5-09 | Emails and SMS with editable texts | Tested; SES and MSG91 Pending integration | Integration tests, messages read from the test folder |
| P5-10 | Complaints with deadlines | Tested | Integration tests, browser journey |
| P5-11 | Orders affected by a recall | Tested | Integration tests |

Known gaps:

| Gap | Planned for |
|---|---|
| Payments, courier, email and SMS use test versions. The adapters for the real providers are written when the accounts are open. | Before launch |
| The browser cannot show the payment window of a real provider yet. | With the Razorpay account |
| An order cannot be sent in parts. | When needed (A-044) |
| Printing was checked on screen, not on paper. | Before launch, on the real printer |

## Phase 6: Leads and CRM

| ID | Task | Status | Evidence |
|---|---|---|---|
| P6-01 | Leads from the store's forms and business applications, one open lead per person | Tested | Integration tests, also with messages that arrive together; browser journey |
| P6-02 | Old enquiries moved to leads | Tested | Migration run on a separate database with old messages |
| P6-03 | Lead list, manual entry, status, notes, history and assignment | Tested | Integration tests, browser journey, also on a 360 px screen without JavaScript |
| P6-04 | One reminder per lead, with an email when it is due | Tested; SES Pending integration | Integration tests, message read from the test folder |
| P6-05 | Conversion to a customer or business account | Tested | Integration tests, browser journey |
| P6-06 | Employees see only their own leads | Tested | Integration tests, browser journey |
| P6-07 | Customer records, and blocking an account | Tested | Integration tests, browser journey |
| P6-08 | Newsletter sign-ups as leads, if turned on in Settings | Tested | Integration tests |

Known gaps:

| Gap | Planned for |
|---|---|
| A blocked person can still order as a guest or register with another email. | When needed |
| Pipeline board, call records, automatic assignment, merging and campaigns. | Release 2 |

## Phase 7: Reports, exports and audit viewer

| ID | Task | Status | Evidence |
|---|---|---|---|
| P7-01 | Reports for sales, orders, stock, near-expiry, refunds and leads | Tested | Integration tests compare the totals with the invoices, credit notes and orders; browser journey |
| P7-02 | CSV and Excel downloads of reports and lists, each written to the audit log | Tested | Integration tests read the files back; browser journey. Not opened in Excel itself. |
| P7-03 | Audit log screen with filters | Tested | Integration tests for every role; browser journey |
| P7-04 | Figures on the overview page | Tested | Integration tests, browser journey |
| P7-05 | A file with a copy of a person's data | Tested | Integration tests |

Speed on the development computer with 100,000 orders and 400,000 audit entries: most reports answer in less than half a second, sales over a full year in about 1.1 seconds, and a file with 16,000 orders in about one second.

Known gaps:

| Gap | Planned for |
|---|---|
| Reports about employees, campaigns, conversion and customers. | Release 2 |
| Products exported to a file do not hold images, documents or attributes. | When needed |

The owner approved Phase 7 on 2026-12-26.

## Phase 8: Hardening

The [test report](TEST_REPORT.md) has the evidence for every Release 1 criterion.

| ID | Task | Status | Evidence |
|---|---|---|---|
| P8-01 | Full journeys in a browser | Tested; providers Mocked | Guest, customer, business, staff, phone, keyboard |
| P8-02 | Security review and fixes | Tested | No open critical, high or medium problem that is not listed for the owner |
| P8-03 | Load test | Tested on the development computer | 95% of answers within 26 ms for 100 people; the limit is 300 ms |
| P8-04 | Accessibility review | Tested | Scan of all pages without a violation. No screen reader test yet |
| P8-05 | Speed on a phone | Tested with sample photos | Main content within 1.5 seconds; the limit is 2.5 |
| P8-06 | Restore from a backup | Tested on the development computer | 99 tables identical |
| P8-07 | Dependency review | Tested | No known vulnerability; all checks also pass on Node.js 26 |
| P8-08 | [Launch checklist](LAUNCH_CHECKLIST.md) | Implemented | For the owner and the developer |

Known gaps are listed at the end of the test report. Fixes from the legal adviser wait for the adviser's answer.

## Additions after Phase 8

Asked for by the owner on 2026-12-26, with another project as the example.

| ID | Task | Status | Evidence |
|---|---|---|---|
| A-01 | Page editor with 24 kinds of sections, their look, dragging and copying | Tested | Integration and component tests, browser journey, accessibility scan in both themes, phone width |
| A-02 | Live preview of unsaved text, in three widths | Tested | Integration and component tests, browser journey; other pages still refuse to be framed |
| A-03 | Search engine settings, structured data and sitemap rules | Tested | Integration and component tests, browser journey |
| A-04 | Duplicate a page, change the date of an article, filter the list | Tested | Integration tests, browser journey |
| A-05 | Back button on every page of the admin panel below a list | Tested | Component test over all pages |
| A-06 | New layout of the product list and the product page, after two pictures from the owner | Tested | Integration and component tests, browser check with several pictures and long texts, accessibility scan in both themes, phone width |

## Later phases

Phase 9 is set out in the [development plan](DEVELOPMENT_PLAN.md). Its tasks are added here when the phase before them is close to finished.

## Waiting on the owner

| Item | Needed for |
|---|---|
| Limit for discounts with a fixed amount: today a discount larger than the price sells for 1 paisa | Before the first discount |
| Hindi: when, and whether the texts should be prepared for it now | Planning |
| Licence status (GST, FSSAI, AYUSH-related) | Launch |
| Target launch month | Dated schedule |
| Company details, dispatch state and bank account (admin panel, Settings) | The first dispatch |
| Accountant: GST on delivery, invoice at dispatch, signature on the invoice, e-invoicing, accounting software | The first real invoice |
| Refund approval limit and quote limit: confirm the starting values in Settings | Launch |
| Razorpay, Shiprocket, Amazon SES and MSG91 accounts | Real payments, deliveries and messages; apply early |
| Legal and compliance adviser: classification rules, HSN codes, policy texts | Before real products are published |
| Final logo and product photos | Launch |

Open risks are in the [decision log](DECISION_LOG.md).
