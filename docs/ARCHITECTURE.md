# Healtheasy: Architecture

Status: the main choices are approved (A-001 to A-010). This document adds the detail, 2026-12-25.

## 1. Overview

```mermaid
flowchart LR
  C[Customers and businesses] --> SF[healthcare-storefront<br/>Next.js]
  E[Employees] --> AD[healthcare-admin-panel<br/>Next.js: CMS and CRM]
  SF --> API[healthcare-api<br/>Express]
  AD --> API
  API --> DB[(MySQL 8.4)]
  API --> R[(Redis)]
  W[Worker<br/>same codebase as the API] --> DB
  W --> R
  API --> PAY[Payment adapter]
  W --> SHIP[Courier adapter]
  W --> MSG[Email and SMS adapters]
  API --> FILES[Public images and<br/>private documents]
```

Only the API and worker connect to the database. The two Next.js apps use the API for everything.

## 2. Folder structure

```text
healtheasy/
  healthcare-storefront/
  healthcare-admin-panel/
  healthcare-api/          API and worker
  docs/
```

Each app has its own dependencies, tests and deployment. No app imports another app's code. The API publishes an OpenAPI file, and each frontend generates its own typed client from it.

## 3. API design

| Topic | Approach |
|---|---|
| Routes | `/v1/store/*` for the storefront, `/v1/admin/*` for the admin panel, `/v1/webhooks/*` for providers |
| Layers | Route, validation, permission check, service, database |
| Modules | As listed in the [database design](DATABASE_DESIGN.md). A module uses another only through its service. |
| Errors | One format with a stable code, a readable message, field errors and a request ID |
| Lists | Pagination, filters and sorting, with a maximum page size |
| Repeat protection | Checkout, payment and refund requests need an idempotency key |

## 4. Login and sessions

- The browser sends its login only to the website it is on. The Next.js server passes it to the API with a key that only the websites and the API know (A-020).
- Sessions are random tokens in secure, HTTP-only cookies. The database stores only a hash and is asked on every request (A-021).
- Staff and customers use separate tables, cookies and login routes.
- Changes made with cookies need a CSRF token tied to the session, and are refused when they come from another website.
- Admin sessions are shorter and ask for 2FA again before sensitive actions (A-022).

## 5. Background work

An event such as "order paid" is saved to an outbox in the same transaction as the change itself. The worker then sends messages and updates other systems. A crash between the two steps cannot lose the event.

The worker (`healthcare-api/src/worker.ts`) publishes scheduled pages, releases expired reservations, records near-expiry stock and compares stock totals with their movements. Each job is claimed in MySQL first, so several workers can run without doing a job twice (A-034). Since Phase 5 it also sends the outbox, sends approved refunds, asks the payment provider about payments whose confirmation never arrived, cancels unpaid orders after their stock hold ends, and closes quotes that have run out. Once a day it removes ended logins, used codes and old messages (A-073).

If Redis is unavailable, checkout and stock remain correct because MySQL holds the true state. Pages may be slower and background work waits.

## 6. External services

| Need | First adapter | If it fails |
|---|---|---|
| Payment | Razorpay | Order stays pending. The worker checks with the provider later. |
| Courier | Shiprocket | Staff book manually and enter tracking. |
| Email | Amazon SES | Retried, then shown to staff. |
| SMS | MSG91 | Retried. Cash on delivery is unavailable while OTPs cannot be sent. |
| Public images | Cloudinary | Placeholder image shown. |
| Private documents | Private S3 storage | Upload can be retried. |

Only the test versions exist so far. The adapters for the real providers are written once the accounts are open.

Every adapter has a test version for development. The payment test version shows a page where the tester chooses whether the payment succeeds, and sends a signed message just as a provider does. The courier's test version, used for the PIN code check, treats PIN codes that start with 9 as not deliverable. The live environment refuses to start with a test adapter switched on.

## 7. Storefront performance

Pages are rendered on the server for each request. Each API process keeps public catalogue and content answers in memory for 10 seconds, only for visitors who are not logged in, so a change is visible after at most 10 seconds (A-068). Wholesale prices, carts, checkout and account pages are never kept.

## 8. Environments

| Environment | Purpose |
|---|---|
| Local | Development with Docker, sample data and test adapters |
| Staging | Production-like testing with provider test accounts |
| Production | AWS Mumbai, managed MySQL with daily backups and point-in-time recovery |

Secrets stay in a secret manager and never in Git. A cost estimate comes before any paid service is opened.

## 9. Monitoring

Structured logs carry a request ID across all apps. Alerts cover failed payments, failed jobs, stock differences, error rates, slow requests and failed backups.
