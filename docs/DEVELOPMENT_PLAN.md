# Healtheasy: Development Plan

Approved to start on 2026-12-25. Progress is tracked in [PROJECT_STATUS.md](PROJECT_STATUS.md). IDs such as INV-3 refer to the [requirements](REQUIREMENTS.md).

## How to read this plan

**Effort** is a rough size for Claude's working time: S is under 30 minutes, M is 30 to 60 minutes, L is one to two hours. It excludes owner reviews, provider approvals, legal review and content preparation, which will decide the real calendar.

**Release 1** is phases 1 to 5, the Release 1 parts of phases 6 and 7, and phases 8 and 9. **Release 2** repeats phases 6 to 9 for the remaining CRM, reporting and campaign features.

Every phase ends with all checks passing, updated documents and a working application.

| Phase | Result | Depends on | Effort |
|---|---|---|---|
| 1 | Foundation | 0 | M |
| 2 | Database, login, roles, audit | 1 | L |
| 3 | Catalogue, stock, pricing, CMS | 2 | L |
| 4 | Storefront | 3 | L |
| 5 | Checkout to refund | 3, 4 | L |
| 6 | Leads and CRM | 2 | M (R1), M (R2) |
| 7 | Reports, audit viewer, exports | 5, 6 | M (R1), M (R2) |
| 8 | Hardening | All above | L |
| 9 | Launch | 8 | M |

## Phase 1: Foundation

| | |
|---|---|
| Objective | Three running apps with shared standards, so later work starts from tested ground. |
| Modules | API core, design system, storefront shell, admin shell, local environment |
| Tasks | P1-01 to P1-12 in the tracker |
| Dependencies | Phase 0 approval. Docker for the database and Redis parts. |
| Database | First migration with the `settings` table, separate migration and application accounts |
| API | Health and readiness, error format, request IDs, OpenAPI file, route access declarations |
| Frontend | Theme tokens, core components, both app shells, component preview page |
| Acceptance | All apps build and run. Admin shows live API, database and Redis status. Text contrast passes WCAG AA in both themes. |
| Tests | Error format, configuration, access declarations, health states, components, contrast |
| Deliverables | Repository, running apps, automated checks |
| Risks | 8 GB of memory is tight; keep containers small and run builds one at a time |

## Phase 2: Database, login, roles and audit

| | |
|---|---|
| Objective | Nobody can reach anything they should not, and every important action is recorded. |
| Modules | Staff access, customers, businesses, privacy, audit, settings |
| Tasks | Schema and grants; staff and customer login; sessions; password reset; 2FA and recovery codes; permission engine and matrix screen; employee screens; business application and approval; audit writer; rate limits |
| Dependencies | Phase 1 |
| Database | Staff, customer, organisation, consent, audit and settings tables |
| API | `/v1/store/auth`, `/v1/store/account`, `/v1/admin/auth`, `/v1/admin/employees`, `/v1/admin/roles`, `/v1/admin/organisations` |
| Frontend | Login, 2FA setup, employees, permission matrix, business approval; customer login and account |
| Acceptance | CUS and SEC criteria |
| Tests | Every admin route against every role; session ending; code reuse; lockout; audit grants |
| Deliverables | Working login for staff, customers and businesses |
| Risks | Superadmin lockout; solved with recovery codes and a second Superadmin account |

## Phase 3: Catalogue, stock, pricing and CMS

| | |
|---|---|
| Objective | Staff can prepare a complete, compliant catalogue and website without a developer. |
| Modules | Catalogue, compliance, pricing, tax, stock, CMS, media, worker |
| Tasks | Products and variants; classification rules and publish gate; price lists; batches, movements and reservations; import; pages, menus, banners and articles; publishing schedule; worker process |
| Dependencies | Phase 2. Cloudinary account for real uploads. |
| Database | Catalogue, compliance, pricing, stock and CMS tables |
| API | `/v1/admin/products`, `/stock`, `/price-lists`, `/cms`, `/media`; `/v1/store/products`, `/categories`, `/content` |
| Frontend | Admin screens for each module |
| Acceptance | CAT, PRC, INV and CMS criteria |
| Tests | 50 buyers for 10 units; publish gate; price breaks; import rollback; scheduled publishing |
| Deliverables | Usable admin for products, stock and content |
| Risks | Classification rules need the adviser; kept as editable data |

## Phase 4: Storefront

| | |
|---|---|
| Objective | A fast, accessible shop for retail and business customers. |
| Modules | Home, listing, search, product, articles, account, wishlist, enquiry forms |
| Tasks | Page templates from CMS data; filters; product page; business pricing view; SEO, sitemap and structured data; reviews |
| Dependencies | Phase 3 API contracts. Screens can start once those are agreed. |
| Database | Reviews and wishlist tables; search indexes |
| API | Remaining `/v1/store/*` read endpoints |
| Frontend | All public pages |
| Acceptance | CUS, CAT and UX criteria |
| Tests | Wholesale price leakage; keyboard journeys; page speed; search results |
| Deliverables | Browsable store |
| Risks | Product photos arriving late |

## Phase 5: Checkout, payment, orders and refunds

| | |
|---|---|
| Objective | Take money correctly and deliver what was bought. |
| Modules | Cart, quotes, orders, payments, invoicing, shipping, returns, notifications |
| Tasks | Cart; checkout; payment adapter and webhooks; cash on delivery OTP; bank transfers; quotes; invoices and credit notes; courier adapter; returns; refunds; message templates and outbox |
| Dependencies | Phases 3 and 4. Razorpay, Shiprocket, SES and MSG91 test accounts. |
| Database | Cart, quote, order, payment, shipping, return, invoice and notification tables |
| API | `/v1/store/cart`, `/checkout`, `/orders`, `/returns`; `/v1/admin/orders`, `/quotes`, `/refunds`; `/v1/webhooks/*` |
| Frontend | Cart, checkout, order tracking; admin order, quote, return and refund screens |
| Acceptance | CHK, ORD and NOT criteria |
| Tests | Double payment, repeated and forged webhooks, late payment, partial refund, GST split, invoice numbering |
| Deliverables | Complete order cycle using provider test accounts |
| Risks | Provider and SMS approvals; apply during Phase 2 |

## Phase 6: Leads and CRM

| | |
|---|---|
| Objective | No enquiry is lost, and every follow-up has an owner. |
| Modules | Forms, leads, reminders; R2 pipeline, calls, assignment rules, campaigns |
| Tasks | R1: forms, lead inbox, duplicate check, assignment, notes, reminder, conversion. R2: visual pipeline, merging, automation, campaigns |
| Dependencies | Phase 2. Can run beside phases 4 and 5. |
| Database | Forms, submissions, leads, activities, follow-ups; R2 campaigns and rules |
| API | `/v1/store/forms`, `/v1/admin/leads`, `/v1/admin/follow-ups` |
| Frontend | Lead list, lead page, reminders; R2 pipeline board |
| Acceptance | CRM criteria |
| Tests | Access by assignment; duplicate matching; conversion to existing customers; email failure |
| Deliverables | Working lead desk |
| Risks | Spam submissions; handled with rate limits and a hidden check field |

## Phase 7: Reports, exports and audit viewer

| | |
|---|---|
| Objective | Owners can see how the business is doing and who changed what. |
| Modules | Dashboard, reports, exports, audit viewer |
| Tasks | R1: sales, orders, stock, expiry, refunds, leads, exports, audit viewer. R2: employee, campaign, conversion and customer reports |
| Dependencies | Phases 5 and 6 |
| Database | Export jobs, reporting indexes |
| API | `/v1/admin/reports`, `/exports`, `/audit-logs` |
| Frontend | Dashboard and report screens |
| Acceptance | REP criteria |
| Tests | Totals against orders and invoices; export permission and audit record |
| Deliverables | Reports for daily use |
| Risks | Slow reports; measured with realistic data |

## Phase 8: Hardening

| | |
|---|---|
| Objective | Find problems before customers do. |
| Modules | All |
| Tasks | Full journeys; security review; load test; accessibility review; backup restore; dependency review; legal adviser fixes |
| Dependencies | All Release 1 features |
| Database | Index tuning only |
| API | Fixes only |
| Frontend | Fixes only |
| Acceptance | Every Release 1 criterion has evidence. No open critical or high issue. |
| Tests | End-to-end, load, security, accessibility, restore |
| Deliverables | Test report and launch checklist |
| Risks | Late legal findings; ask the adviser to review during Phase 3 |

## Phase 9: Launch

| | |
|---|---|
| Objective | Go live safely, with a way back. |
| Modules | Hosting, monitoring, live providers |
| Tasks | Cost estimate and approval; staging; production; live provider accounts; domain; alerts; staff training; first real order and refund |
| Dependencies | Phase 8, licences, legal review, final logo and photos |
| Database | Migration rehearsal on a copy |
| API | Live configuration |
| Frontend | Final content |
| Acceptance | One real order is paid, dispatched, delivered and refunded. Restore and rollback are rehearsed. |
| Tests | Smoke tests in production |
| Deliverables | Live platform, deployment guide, handover |
| Risks | Licences not in place; this blocks launch |

## Parallel work

| Work | Can run together | Condition |
|---|---|---|
| Phase 3 API and admin screens | Yes | Contract merged first |
| Phase 4 storefront and phase 6 CRM | Yes | Different apps and tables |
| Two database migrations | No | One migration owner at a time |
| Two people in one module | No | Each module has one owner at a time |

## Definition of done

Screens, API, database, permissions, audit records and tests work together; checks pass; documents are updated. Each item is labelled Implemented, Tested, Mocked, Pending integration or Production verified.
