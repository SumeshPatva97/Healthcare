# Changelog

## 0.10.0 (2026-12-26)

- Product lists have a new layout: the way back in a dark bar, the title in a bar of its own, categories as tabs, filters in one row, and three large cards in a row with the saving on the picture.
- Cards have "Add to cart" and "View" side by side. A product with several options has one button that leads to them.
- The product page shows pictures with arrows on the left and price, quantity, type, brand and description on the right. A link leads to the next product in the category.
- A category can have a text above its products. It is written under Catalogue setup in the admin panel.
- After pulling, run `npm run db:generate` and `npm run db:deploy` in `healthcare-api`.

## 0.9.0 (2026-12-26)

- The page editor has ten new sections: text with image, cards, steps or key points, comparison table, pros and cons, questions of the page, call to action, table of contents, author and share buttons.
- Older sections can do more: notices in five kinds, images in three widths, a heading with its last words in colour, a picture behind the contact form. Every section can have a background, centred text and more or less space.
- Sections are chosen from a list with a short explanation, and can be dragged, copied, closed and added in between.
- A live preview beside the form shows the page while it is written, as wide as a computer, tablet or phone. Nothing is saved or published by it.
- A tab for search engines: title and description with a character count, a preview of the Google result, a picture for shared links, the address of the original, hiding from search engines, and structured data.
- The store describes articles, their place in the website and their questions to search engines by itself.
- Images can be searched and added without leaving the editor. The editor warns before unsaved work is lost.
- Every page of the admin panel for adding or editing something has a back button at the top left. It leads to the list, with the same search and filters.
- Pages can be duplicated, articles can get another date, and the list can be filtered by type and status.
- Hiding an article and publishing it again no longer changes its date.
- After pulling, run `node scripts/setup-local.mjs` in the main folder, and `npm run db:generate` and `npm run db:deploy` in `healthcare-api`.

## 0.8.0 (2026-12-26)

- A security, money and accessibility review of all three apps. All high and medium problems are fixed; the [test report](TEST_REPORT.md) lists them.
- The public catalogue answers much faster when many people browse. A change in the admin panel can take 10 seconds to appear in the store.
- Emails about business decisions and data requests are tried again when sending fails.
- A suspended business can be closed for good. Its GSTIN can then be used in a new application.
- Changing the bank account for transfers asks for a two-factor code.
- Approving a business that changed since the page was opened is refused.
- Deleting content in the admin panel needs a second step. Forms keep the typed text when the connection is lost.
- Ended logins and old messages are removed automatically.
- New scripts measure the load and check that a backup can be restored.
- The [launch checklist](LAUNCH_CHECKLIST.md) lists what is still needed before going live.
- The automatic checks use Node.js 26. Version 22.12 still works for development.

## 0.7.0 (2026-12-26)

- Six reports in the admin panel: sales, orders, stock, near-expiry, refunds and leads, with dates, a chart and tables.
- Reports and lists can be downloaded as CSV or Excel. Every download is written to the audit log.
- An audit log screen with filters shows who changed what and when.
- The overview page shows today, the last 30 days and the 30 days before.
- For a request for a copy of someone's data, staff download one file with everything.
- Deleting someone's personal details now also removes their newsletter sign-up.
- After pulling, run `npm ci`, `npm run db:generate` and `npm run db:deploy` in `healthcare-api`.

## 0.6.0 (2026-12-26)

- Messages from the store's forms and business applications become leads. A second message from the same person joins the open lead.
- Lead screens in the admin panel: search and filters, adding leads by hand, status, notes, history, one reminder, assignment, and conversion to a customer or business.
- Employees get an email when a lead is given to them, when its person writes again and when a reminder is due.
- Customer records with orders, leads and complaints. An account can be blocked.
- A setting decides whether newsletter sign-ups become leads. It starts turned off.
- The admin panel has its own page for records that do not exist or belong to someone else.
- The Enquiries screen is gone. Its messages were moved to leads.
- After pulling, run `npm ci`, `npm run db:generate` and `npm run db:deploy` in `healthcare-api`.

## 0.5.0 (2026-12-26)

- Cart and checkout for guests, customers and approved businesses, with coupons and delivery charges.
- Three ways to pay: online (with a test provider for now), cash on delivery confirmed by a phone code, and bank transfer for businesses.
- Order pages for buyers, also without an account: pay again, cancel, order again, invoice, return.
- Quotes for large business orders: ask, answer with prices, accept, order.
- Admin screens for orders, bank transfers, quotes, returns, refunds, invoices, complaints and messages. A packing slip, invoice and credit note can be printed, and invoices exported as CSV.
- Dispatch takes the earliest expiring batch, creates the GST invoice and books the courier (with a test courier for now).
- Refunds above a limit need a second person. Returns are checked by staff before stock goes back on sale.
- Emails and SMS for every step, with texts that can be changed in the admin panel.
- A recall now lists the orders that received the batch. Buyers of delivered products can write a review.
- After login, people return to checkout or to the order they opened.
- After pulling, run `node scripts/setup-local.mjs`, then `npm ci`, `npm run db:generate` and `npm run db:deploy` in `healthcare-api`. Fill in the business details under Settings before sending the first order.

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
