# Healtheasy: Launch Checklist

For the owner and the developer. Work from top to bottom. Tick an item only when the last column is true. IDs such as R-003 refer to the [decision log](DECISION_LOG.md); test results are in the [test report](TEST_REPORT.md).

**Launch is blocked** while any item marked ⛔ is open.

## 1. Owner and legal

| | What | Who | Done when |
|---|---|---|---|
| ☐ | ⛔ Licences for what will be sold: GST, FSSAI, AYUSH-related (R-004) | Owner, adviser | The adviser has said in writing which are needed, and the owner holds each one |
| ☐ | ⛔ Classification rules, HSN codes, label details, claims and the shelf-life rule are reviewed (R-003) | Adviser | Written answer; changes are made in the admin panel |
| ☐ | ⛔ Policy texts: terms, privacy, shipping, returns | Adviser, owner | All four are published. Until terms and privacy are published, a new customer's consent is recorded against a draft |
| ☐ | How long customer and tax records are kept (A-027, A-056) | Adviser | Written answer, entered in the decision log |
| ☐ | ⛔ GST on delivery, invoice at dispatch, signature on the invoice (Q-011a); whether e-invoicing is needed; which accounting software reads the export | Accountant | Written answers, and the accountant has seen a sample invoice and credit note |
| ☐ | Name of the grievance officer | Owner | Entered in Settings and shown on the complaints page of the store |
| ☐ | Launch month | Owner | A date is agreed with everyone on this list |

## 2. Provider accounts

Apply early: some approvals take time (R-005). The code for each live provider **is not written yet**. The API refuses to start in production with the test versions, so this comes before staging.

| | What | Who | Done when |
|---|---|---|---|
| ☐ | ⛔ Razorpay: account, live keys, signed messages (webhook), payment window in the store | Owner opens the account, developer connects it | A test-mode payment and refund work on staging |
| ☐ | ⛔ Shiprocket: account, pickup address, tracking messages | Owner, developer | A booking and a tracking update work on staging. Booking by hand already works as a fallback |
| ☐ | ⛔ Amazon SES: sending domain confirmed, permission to email any address | Owner, developer | An order email arrives in an ordinary inbox, not in spam |
| ☐ | ⛔ MSG91: sender ID and a template approved for every SMS text | Owner, developer | The template IDs are entered under Messages, and a code arrives on a phone |
| ☐ | ⛔ Cloudinary for public images; private storage for business documents and return photos | Owner, developer | A product image shows in the store. A business document opens only through its short link |
| ☐ | Domain name | Owner | The owner's account holds the domain, and two people can log in to it |

## 3. Content and data

| | What | Who | Done when |
|---|---|---|---|
| ☐ | ⛔ Settings, company: legal name, GSTIN, address, dispatch state, bank account, FSSAI licence number | Owner | An order on staging can be dispatched, and its invoice shows the right details |
| ☐ | Settings, team email | Owner | The team gets an email about a test order that needs attention. Without this address nobody is told |
| ☐ | ⛔ Settings, starting values (Q-010a, A-055): quote above ₹50,000 before GST; refund approval above ₹2,000; stock held 3 days for a bank transfer; business delivery ₹100 for the first kilogram and ₹20 for each further one | Owner | Each value is confirmed or changed |
| ☐ | Settings, agreed values: cash on delivery up to ₹2,000; retail delivery ₹60, free above ₹999 | Owner | Checked on the Settings page |
| ☐ | Final logo | Owner | It is on the store, the admin panel, the invoice and the browser tab |
| ☐ | Home, About us and Contact us pages, menus, FAQs | Owner, editor | Published and read once on a phone |
| ☐ | ⛔ HSN codes with GST rates, brands, categories | Owner, accountant | Every product has an HSN code the accountant agrees with |
| ☐ | ⛔ Products: import from Excel, photos, documents, compliance review | Editor, then an approver | No product is still in review, and nothing on sale is a sample |
| ☐ | ⛔ Opening stock as batches with batch number, dates and MRP | Warehouse | A count of the shelf equals the Stock page |
| ☐ | Business price list | Owner | An approved test business sees the right prices; a retail customer does not |
| ☐ | Starting with an empty database: no sample products, test customers or test orders | Developer | Production was never filled from a development or staging copy |

## 4. Configuration and secrets

| | What | Who | Done when |
|---|---|---|---|
| ☐ | Servers run the current long-term version of Node.js, 26.15.1 or later (R-006) | Developer | `node --version` on every server |
| ☐ | API: `NODE_ENV=production`, `STOREFRONT_ORIGIN` and `ADMIN_ORIGIN` with the real addresses, `DATABASE_URL`, `REDIS_URL`, live providers | Developer | The API and the worker start. They stop and name the problem when a value is wrong |
| ☐ | ⛔ New random `SIGNING_KEY`, `DATA_ENCRYPTION_KEY` and `INTERNAL_API_KEY`, 64 hexadecimal characters each, never used elsewhere | Developer | They are in the secret manager and in no file, message or repository. The code repository is public |
| ☐ | ⛔ A second copy of `DATA_ENCRYPTION_KEY`, apart from the database backups | Owner, developer | Two people can reach it. Without it nobody with two-step login can use their app code after a restore |
| ☐ | Both websites: `API_URL`, `MEDIA_ORIGIN`, the same `INTERNAL_API_KEY` as the API. Store also: `SITE_URL`, and `ADMIN_ORIGIN` for the live preview. Admin panel also: `STORE_ORIGIN` | Developer | Logging in works from two networks, and links in search results start with the real address. A website with a missing key or a missing `SITE_URL` starts without a warning, so check it |
| ☐ | Each live adapter gives up after a few seconds, and Razorpay sends a payment message again after the answer 409 | Developer | Tried on staging with the provider switched off |
| ☐ | The database connection checks the certificate of the hosting (`ssl`) | Developer | The API refuses a connection with a wrong certificate |
| ☐ | Two database accounts: the migration account only for releases, the application account for the API and worker | Developer | `MIGRATION_DATABASE_URL` is not set on the running servers, and `SHADOW_DATABASE_URL` is not used at all |

## 5. Hosting and backup

| | What | Who | Done when |
|---|---|---|---|
| ☐ | ⛔ Cost estimate, before any sign-up (D-043) | Developer writes, owner approves | Written approval |
| ☐ | Staging and production, separate, in AWS Mumbai (D-043) | Developer | Different databases, keys and provider accounts |
| ☐ | Website, admin panel, API and worker each run and restart by themselves | Developer | After stopping each one, it comes back. Without the worker no message, refund or scheduled page goes out |
| ☐ | At least two API processes behind the load balancer | Developer | The load test passes on staging, and stopping one process stops nobody from buying |
| ☐ | HTTPS only. The load balancer adds the visitor's address as the last entry of `X-Forwarded-For` | Developer | An `http://` address leads to `https://`; the audit log shows real addresses, not one for everybody |
| ☐ | Database and Redis cannot be reached from the internet | Developer | A connection from outside is refused |
| ☐ | ⛔ Daily backups and recovery to a point in time | Developer | A restore into an empty database was done and compared, with the time it took written down |
| ☐ | The database ends any read that takes longer than 30 seconds (`max_execution_time`) | Developer | A slow test query is stopped. Otherwise one forgotten query can slow down the store for everybody |
| ☐ | Alerts: failed payments, failed jobs, stock differences, errors, slow requests, failed backups | Developer | A test alert reached a person's phone |

## 6. Last checks

| | What | Who | Done when |
|---|---|---|---|
| ☐ | ⛔ Test report has no open critical or high problem, and the measurements were repeated on staging with real photos | Developer | Both read it together |
| ☐ | Automatic checks pass for the exact version that goes live | Developer | Green on GitHub |
| ☐ | Migration rehearsed on a copy | Developer | `npm run db:deploy` finished on the copy, with its time written down |
| ☐ | ⛔ Way back rehearsed on staging (section 8) | Developer | Previous version was running again, with its time written down |
| ☐ | Whole journeys on staging: guest order, cash order, business order with quote, cancellation, return and refund | Owner, developer | Each one was done by hand on a phone and on a computer |
| ☐ | Speed on a mid-range phone with a 4G connection | Developer | Home, list and product page show their main content within 2.5 seconds |
| ☐ | Invoice, credit note and packing slip printed on the real printer; export opened in Excel | Owner, accountant | They are readable and complete |
| ☐ | Staff training: orders, batches, returns, refunds, complaints, leads | Owner | Every employee did their own task once on staging |

## 7. Launch day

| | What | Who | Done when |
|---|---|---|---|
| ☐ | Back up, then run the migrations: `npm run db:deploy` | Developer | It ends without an error |
| ☐ | Start API (`npm start`), worker (`npm run start:worker`) and both websites | Developer | `/v1/health/ready` answers "up" for the database and for Redis |
| ☐ | First Superadmin: `npm run staff:create-superadmin -- --email … --name …`. The link works for three days. The command reads its values from a `.env` file, so arrange that for this one run | Developer, owner | The owner has logged in with two-step login and stored the recovery codes. A second Superadmin exists |
| ☐ | Each employee has an own account with only the modules they need | Owner | Nobody shares a login |
| ☐ | ⛔ One real order with real money: paid, invoiced, dispatched, delivered, refunded | Owner, developer | The money, the parcel, the invoice, the credit note and every message arrived |
| ☐ | Open the store to everyone | Owner | The owner says so in writing |
| ☐ | Watch the first day: orders that need attention, failed messages, failed jobs, stock check | Developer, support | Looked at every hour, then daily for two weeks |

## 8. Way back

Agree on this **before** launch day.

| | What | Who | Done when |
|---|---|---|---|
| ☐ | Who decides to go back, and who does it | Owner | Two names and phone numbers are written here: ______ |
| ☐ | When to go back: payments are taken without an order, wrong prices, customers see someone else's data, or nobody can order | Owner, developer | Both agree on this list |
| ☐ | Previous version of all four programs is kept ready | Developer | It can be started without building it again |
| ☐ | The previous version works with the new database structure, or there is a tested step for it | Developer | Tried on staging |
| ☐ | Restoring the database is the last choice, because orders placed after the backup would be lost | Developer | The steps say how to stop orders first and how to compare payments with the provider afterwards |
| ☐ | A notice for customers and a way to answer them | Owner | The text is written, and somebody answers the phone and email |
