# Changelog

## 0.4.0 (2026-12-25)

- The store has product, category, search and article pages, with filters, sorting, related products and prices for approved businesses.
- Wishlist, and product reviews that staff check before they are shown.
- Contact, product question and feedback forms. Messages arrive on the new Enquiries screen in the admin panel.
- A PIN code check on the product page, using a test courier.
- Customers can change their email address. Business owners can delete documents and cancel invitations.
- Sitemap, robots file and structured data for search engines.
- `npm run db:sample` fills an empty local database with sample products.
- After pulling, run `node scripts/setup-local.mjs` and `docker compose up -d --wait`, then `npm ci`, `npm run db:generate` and `npm run db:deploy` in `healthcare-api`.

## 0.3.0 (2026-12-25)

- Products with variants, nutrition facts, documents and images. A product goes on sale only after it has everything its classification needs and an approver accepts it.
- Excel and CSV import that shows every mistake before anything is saved.
- Price lists with quantity prices, discounts, coupons, and GST rates with start dates.
- Stock by batch with expiry, reservations, near-expiry and low-stock warnings, blocking and recalls. Movements cannot be edited.
- Website pages, policies and articles with drafts, preview, versions and scheduled publishing. Menus, banners, popups, questions, redirects and a media library.
- The store website shows published pages, menus and popups, and handles newsletter links.
- A separate worker process runs scheduled jobs. `node scripts/dev.mjs` starts it too.
- Consent records now name the published version of the policy that was accepted.
- After pulling, run `node scripts/setup-local.mjs`, then `npm ci`, `npm run db:generate` and `npm run db:deploy` in `healthcare-api`.

## 0.2.0 (2026-12-25)

- Staff login with 2FA, recovery codes, invitations, password reset and session limits.
- Permission engine with roles, modules and record scope. Admin screens for employees and the permission matrix.
- Customer registration, login, profile, phone verification, addresses, sessions and optional 2FA.
- Business applications with documents, review, suspension and team members.
- Consent records and customer data requests.
- Audit log that is saved with each change and cannot be edited. Database rights are set table by table.
- CSRF protection and a strict content security policy on both websites.
- Run `node scripts/setup-local.mjs` and `node scripts/upgrade-local-database.mjs` once on computers set up during Phase 1.

## 0.1.0 (2026-12-25)

- Phase 0 documents approved.
- API foundation: configuration checks, safe logging, shared error format, health checks, route access declarations and generated OpenAPI file.
- Design system: dark and light themes, glass and solid surfaces, core components, automated contrast check.
- Storefront and admin shells. The admin overview shows live system status.
- Local MySQL 8.4 and Redis with separate migration and application accounts. First migration adds `settings`.
