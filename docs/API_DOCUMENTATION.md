# Healtheasy: API Contracts

The exact contract for finished endpoints is [api/openapi.json](api/openapi.json), generated from the API's own validation rules. This page sets the shared rules and lists the Release 1 endpoints planned for each phase. A planned endpoint becomes binding when its schema is merged, before any screen is built on it.

## 1. Shared rules

| Topic | Rule |
|---|---|
| Base paths | `/v1/store`, `/v1/admin`, `/v1/webhooks`, `/v1/health` |
| Format | JSON with camelCase names. Dates in ISO 8601 UTC. |
| Money | Whole paise with a currency, such as `{ "amount": 49900, "currency": "INR" }` |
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
| POST | `/v1/admin/auth/login`, `/two-factor`, `/logout`, `/accept-invite` | Public or staff |
| GET, POST, PATCH | `/v1/admin/employees` | `employees` |
| POST | `/v1/admin/employees/{id}/reset-two-factor` | Superadmin |
| GET, PUT | `/v1/admin/roles/{id}/permissions` | `roles` |
| GET, POST | `/v1/admin/organisations`, `/{id}/approve`, `/{id}/reject`, `/{id}/suspend` | `organisations` |

## 4. Phase 3

| Method | Path | Access |
|---|---|---|
| GET, POST, PATCH | `/v1/admin/products`, `/variants`, `/categories`, `/brands`, `/attributes` | `products` |
| POST | `/v1/admin/products/{id}/submit`, `/approve`, `/archive` | `products`, `compliance` |
| POST, GET | `/v1/admin/product-imports` | `products` |
| GET, POST, PATCH | `/v1/admin/price-lists`, `/discounts`, `/coupons` | `pricing` |
| GET, POST | `/v1/admin/tax-rates` | `tax` |
| GET, POST | `/v1/admin/batches`, `/stock-movements`, `/recalls` | `stock` |
| GET, POST, PATCH | `/v1/admin/pages`, `/menus`, `/banners`, `/articles`, `/faqs`, `/popups`, `/redirects` | `cms` |
| POST | `/v1/admin/pages/{id}/publish`, `/unpublish`, `/schedule`, `/restore` | `cms` approve |
| POST | `/v1/admin/media/uploads` | `cms` |

## 5. Phase 4

| Method | Path | Access |
|---|---|---|
| GET | `/v1/store/products`, `/products/{slug}`, `/categories`, `/brands` | Public. Prices depend on the customer. |
| GET | `/v1/store/content/{slug}`, `/articles`, `/menus` | Public |
| GET, POST | `/v1/store/products/{slug}/reviews` | Public to read, verified buyer to write |
| GET, PUT, DELETE | `/v1/store/wishlist` | Customer |
| GET | `/v1/store/delivery-check?pincode=` | Public |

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
