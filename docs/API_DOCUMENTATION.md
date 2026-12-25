# Healtheasy: API Contracts

The exact contract for finished endpoints is [api/openapi.json](api/openapi.json), generated from the API's own validation rules. This page sets the shared rules and lists the Release 1 endpoints planned for each phase. A planned endpoint becomes binding when its schema is merged, before any screen is built on it.

## 1. Shared rules

| Topic | Rule |
|---|---|
| Base paths | `/v1/store`, `/v1/admin`, `/v1/webhooks`, `/v1/health` |
| Format | JSON with camelCase names. Dates in ISO 8601 UTC. |
| Money | Whole paise in fields that end in `Paise`, such as `"pricePaise": 49900`. The currency is always INR. Tax and percentages are whole hundredths of a percent, so 18% is `1800`. |
| IDs | Public IDs only. Internal numbers are never exposed. |
| Login | Secure session cookie. Staff and customer cookies are separate. |
| Changes | Requests that change data need a CSRF token |
| Repeat protection | `Idempotency-Key` header is required for checkout, payment and refund requests |
| Lists | `?page=1&pageSize=20&sort=-createdAt`, up to 100 per page |
| List response | `{ "data": [], "meta": { "page": 1, "pageSize": 20, "total": 0 } }` |
| Access | Every endpoint declares its access. One that does not cannot be registered. |

### Errors

```json
{
  "error": {
    "code": "VALIDATION_FAILED",
    "message": "Some details need correcting.",
    "requestId": "b0b6f6c2-3a0e-4c7a-9f0e-0d6f2f0f8c11",
    "fields": [{ "path": "email", "message": "Enter a valid email address." }]
  }
}
```

| Status | Code | Meaning |
|---|---|---|
| 400 | `VALIDATION_FAILED`, `MALFORMED_REQUEST` | The request is not valid |
| 401 | `UNAUTHENTICATED` | Login or 2FA is needed |
| 403 | `FORBIDDEN` | Logged in without permission |
| 403 | `REAUTHENTICATION_REQUIRED` | A new 2FA code is needed. Send it to `/v1/admin/auth/two-factor`, then repeat the request. |
| 404 | `NOT_FOUND` | Missing, or outside the person's scope |
| 409 | `CONFLICT` | Duplicate, out of stock, or changed by someone else |
| 413 | `PAYLOAD_TOO_LARGE` | The request is too big |
| 429 | `RATE_LIMITED` | Too many attempts |
| 500 | `INTERNAL_ERROR` | Unexpected fault. Details are logged, never returned. |

A record outside someone's scope returns 404, so its existence is not revealed.

## 2. Phase 1

| Method | Path | Access |
|---|---|---|
| GET | `/v1/health/live` | Public |
| GET | `/v1/health/ready` | Public. Reports only up or down for each dependency. |

## 3. Phase 2

| Method | Path | Access |
|---|---|---|
| POST | `/v1/store/auth/register`, `/login`, `/logout`, `/forgot-password`, `/reset-password`, `/verify` | Public or customer |
| GET, PATCH | `/v1/store/account` | Customer |
| GET, DELETE | `/v1/store/account/sessions` | Customer |
| POST, DELETE | `/v1/store/account/two-factor` | Customer |
| GET, POST, PATCH, DELETE | `/v1/store/account/addresses` | Customer |
| POST, GET | `/v1/store/business-applications` | Customer |
| POST | `/v1/store/privacy-requests` | Customer |
| POST | `/v1/admin/auth/login`, `/two-factor`, `/two-factor/setup`, `/two-factor/confirm`, `/logout`, `/forgot-password`, `/reset-password`, `/accept-invite` | Public or staff |
| GET | `/v1/admin/auth/session` | Staff |
| GET, POST, PATCH | `/v1/admin/employees`, `/{id}`, `/{id}/resend-invite`, `/{id}/disable`, `/{id}/enable` | `employees` |
| PUT | `/v1/admin/employees/{id}/role`, `/{id}/modules` | Superadmin, recent 2FA |
| POST | `/v1/admin/employees/{id}/reset-two-factor` | Superadmin, recent 2FA |
| GET, PUT | `/v1/admin/roles`, `/roles/{id}/permissions`, `/roles/{id}/two-factor-policy` | `roles`; changes need the Superadmin and recent 2FA |
| GET, POST | `/v1/admin/organisations`, `/{id}/approve`, `/{id}/reject`, `/{id}/suspend`, `/{id}/request-information`, `/{id}/assign` | `organisations` |
| POST, GET | `/v1/admin/organisations/{id}/documents/{documentId}/link`, `/content` | `organisations`; the link lasts one minute |
| GET, PATCH | `/v1/admin/privacy-requests` | `customers` delete |

## 4. Phase 3

| Method | Path | Access |
|---|---|---|
| GET, POST, PATCH | `/v1/admin/products`, `/{id}`, `/{id}/variants`, `/{id}/images`, `/{id}/documents` | `products` |
| POST | `/v1/admin/products/{id}/submit`, `/approve`, `/return`, `/archive`, `/restore` | `products`; approval needs `compliance` approve |
| GET, POST, PATCH, PUT | `/v1/admin/brands`, `/categories`, `/attributes`, `/{id}/archived`, `/{id}/values` | `products` |
| GET, PUT | `/v1/admin/regulatory-classes`, `/{key}/requirements` | `products` to read, `compliance` to change |
| GET, POST | `/v1/admin/product-imports`, `/template`, `/{id}/apply`, `/{id}/cancel` | `products`; a file with prices also needs `pricing` update |
| GET, POST, PUT | `/v1/admin/price-lists`, `/{id}/prices`, `/{id}/prices/{variantId}`, `/{id}/businesses`, `/v1/admin/organisations/{id}/price-list` | `pricing` |
| GET, POST, PUT, DELETE | `/v1/admin/discounts`, `/coupons` | `pricing` |
| GET, POST | `/v1/admin/tax-rates`, `/{id}/rates` | `tax` |
| GET, POST | `/v1/admin/stock`, `/stock/alerts`, `/batches`, `/batches/{id}/movements`, `/block`, `/unblock` | `stock` |
| GET, POST | `/v1/admin/recalls` | `recalls`; a recall needs recent 2FA |
| GET, POST, PUT | `/v1/admin/pages`, `/{id}`, `/{id}/restore-version`, `/{id}/preview-link`, `/{id}/slug`, `/{id}/archived` | `cms` |
| POST | `/v1/admin/pages/{id}/publish`, `/unpublish`, `/schedule` | `cms` approve |
| GET, POST, PUT, DELETE | `/v1/admin/menus`, `/banners`, `/popups`, `/faqs`, `/redirects` | `cms`; anything visitors see needs approve |
| GET, POST, PATCH | `/v1/admin/media`, `/uploads`, `/{id}` | `cms` |
| GET, PATCH | `/v1/admin/settings` | `settings` |
| GET | `/v1/store/categories`, `/products`, `/products/{slug}` | Anyone. Approved businesses see their own prices. |
| GET | `/v1/store/content/layout`, `/pages/{slug}`, `/articles`, `/faqs`, `/redirect`, `/preview` | Public. A preview needs its signed link, which lasts one hour. |
| POST | `/v1/store/newsletter`, `/confirm`, `/unsubscribe` | Public |

## 5. Phase 4

| Method | Path | Access |
|---|---|---|
| GET | `/v1/store/products`, `/products/{slug}`, `/product-filters`, `/categories` | Public. Approved businesses see their own prices. |
| GET | `/v1/store/sitemap` | Public |
| GET, POST | `/v1/store/products/{slug}/reviews`, `/my-review` | Public to read, verified buyer to write |
| GET, PUT, DELETE | `/v1/store/wishlist`, `/{productId}` | Customer |
| GET | `/v1/store/delivery-check?pincode=` | Public |
| POST | `/v1/store/enquiries` | Public, rate limited |
| POST | `/v1/store/account/email`, `/email/confirm` | Customer; the link also needs the password |
| DELETE | `/v1/store/business-applications/{id}/documents/{documentId}` | Business owner, before approval |
| GET, DELETE | `/v1/store/business-applications/{id}/invitations`, `/{invitationId}` | Business owner |
| GET, POST | `/v1/admin/reviews`, `/{id}/approve`, `/{id}/reject` | `reviews` |
| GET, PATCH, POST | `/v1/admin/enquiries`, `/{id}`, `/{id}/assign` | `leads` |

## 6. Phase 5

| Method | Path | Access |
|---|---|---|
| GET, POST, PATCH, DELETE | `/v1/store/cart`, `/cart/items`, `/cart/coupon` | Public |
| POST | `/v1/store/checkout/preview` | Public |
| POST | `/v1/store/orders` | Public or customer; idempotent |
| POST | `/v1/store/orders/{id}/confirm-cod` | Order holder |
| GET, POST | `/v1/store/orders`, `/orders/{id}/cancel`, `/orders/{id}/returns` | Order holder |
| POST, GET | `/v1/store/quotes`, `/quotes/{id}/accept` | Business member |
| POST, GET | `/v1/store/grievances` | Public or customer |
| GET, PATCH, POST | `/v1/admin/orders`, `/{id}/assign`, `/{id}/dispatch`, `/{id}/cancel`, `/{id}/notes` | `orders` |
| GET, POST | `/v1/admin/quotes`, `/bank-transfers`, `/returns`, `/refunds`, `/refunds/{id}/approve` | Matching module |
| POST | `/v1/webhooks/razorpay`, `/v1/webhooks/shiprocket` | Verified provider signature or token |

## 7. Phases 6 and 7

| Method | Path | Access |
|---|---|---|
| POST | `/v1/store/forms/{key}/submissions`, `/v1/store/newsletter` | Public, rate limited |
| GET, POST, PATCH | `/v1/admin/leads`, `/{id}/assign`, `/{id}/activities`, `/{id}/convert` | `leads` |
| GET, POST, PATCH | `/v1/admin/follow-ups` | `leads` |
| GET | `/v1/admin/reports/{report}` | `reports` |
| POST, GET | `/v1/admin/exports` | Export permission for that module |
| GET | `/v1/admin/audit-logs` | `audit` |

## 8. Changing a contract

1. Change the API schema and regenerate the OpenAPI file.
2. Regenerate the typed client in both frontends.
3. Adding a field is safe. Removing or renaming one needs both frontends updated in the same change.
