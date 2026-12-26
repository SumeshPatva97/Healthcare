# Frontend Audit

Made on 2026-12-26 on branch `website-redesign`, from `main` at `7a524f2`. It covers `healthcare-storefront` only. The API, the database and the admin panel do not change.

## 1. What is there

| Topic | Found | What it means for the redesign |
|---|---|---|
| Framework | Next.js 16.5.3 App Router, React 19.3.1, Tailwind 4.3, TypeScript 5.9 | React 19.3 has `<ViewTransition>`, so page transitions need no library |
| Rendering | Pages are rendered on the server for each request. 17 files hold components that run in the browser | 3D must be an addition in the browser. The text of a page may never depend on it |
| Data | One typed client made from the OpenAPI file. Prices come from the API and depend on who asks | New sections use the same client. No price is worked out in the browser |
| Forms | Server actions through `ActionForm`. Buying works without JavaScript | Drawers and quick view are additions. The links and pages below them stay |
| Design | One token file, used by both websites. 21 surfaces share the same three classes | New token values reach every page, including checkout and account. The admin panel needs its own copy to stay as it is |
| CMS | 24 kinds of sections, menus, banners, a popup, redirects, live preview | The new homepage takes its opening text and sections from the CMS page "home" when there is one |
| Security | Strict Content-Security-Policy with a one-time number. No inline styles, no `eval`, no WebAssembly | No decoder that needs WebAssembly (Draco, Meshopt, KTX2). No `style` attribute in server HTML |
| Accessibility | WCAG 2.2 AA in both themes, usable at 320 px | Stays the limit. Moving content that lasts longer than five seconds needs a pause button |
| Tests | 129 store tests, 574 API integration tests | All must keep passing |

## 2. Pages

All of these exist and work: home, products, search, categories, product, cart, checkout, orders and tracking, returns, complaints, login and registration, account (profile, orders, quotes, complaints, wishlist, addresses, security, business, privacy), articles, and every page written in the CMS (about, contact, FAQ, policies).

Missing: pages for brands. The filter exists, so they can be added without the API.

## 3. Real content in the local database

| Content | Count | Effect |
|---|---|---|
| Products | 16 samples, each with one drawing as picture | Good enough to build with |
| 3D models | 0 | See the [asset inventory](3D_ASSET_INVENTORY.md) |
| Brand logos | The API has no field for them | Brands are shown by name |
| Reviews, articles, FAQs, CMS pages, menus | 0 | These sections stay away until there is something real to show |

## 4. Speed before the redesign

Production build, phone screen, processor slowed down four times, 1.6 Mbit/s, middle of three first visits.

| Page | Largest content | Layout shift | Blocking time | JavaScript | Everything |
|---|---|---|---|---|---|
| Home | 1748 ms | 0.000 | 254 ms | 148 kB | 198 kB |
| Products | 1076 ms | 0.001 | 679 ms | 148 kB | 273 kB |
| Product | 1292 ms | 0.000 | 1207 ms | 150 kB | 236 kB |
| Cart | 1220 ms | 0.000 | 443 ms | 148 kB | 201 kB |

## 5. Risks

| Risk | Answer |
|---|---|
| 3D makes the first view slow | The server sends text and a still picture. The scene loads after the page is ready |
| A weak device or no WebGL | Four quality levels, the lowest without 3D. A slow scene steps down by itself |
| A generic model is taken for a real product | The jar in the opening scene carries only our name and is labelled as an illustration. A product shows 3D only with its own model file |
| Invented health claims | Ingredients, prices and reviews come from the API only. Texts describe how the shop works |
| Cart or checkout breaks | Their logic is not touched, only their look |
