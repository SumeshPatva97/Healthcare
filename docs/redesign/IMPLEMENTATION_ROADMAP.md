# Implementation Roadmap

Each part ends with tests, a commit and an update of this table.

| Part | Content | Status |
|---|---|---|
| U1 | Audit, baseline, these documents | Done |
| U2 | Tokens, type, glass components, theme | Done |
| U3 | 3D engine: quality levels, stage, studio light, objects | Done |
| U4 | Homepage opening | Done |
| U5 | Scroll story, categories, ingredients, other homepage sections | Done |
| U6 | 3D viewer on the product page | Done. Waits for models of real products |
| U7 | Product cards, quick view, categories, brand pages | Done |
| U8 | Cart drawer, cart, wishlist, checkout | Cart drawer, cart and wishlist done. Checkout only has the new colours |
| U9 | Account, login, CMS pages, articles | New colours and titles done. Account pages not yet looked at while logged in |
| U10 | Phone, speed, accessibility, regression tests | In progress |

## Open points

- Measure speed again in the production build. The first measurement of the new store showed a higher blocking time than before, on pages without 3D as well. The cause is not known yet.
- Find out why one browser tab crashed while scrolling the 3D scene. It has not happened again in later runs.
- From the code review: the 3D check runs on product pages without a model, the list of known models in `product-model.ts` has no limit, a swipe on the 3D viewer does not scroll the page, and dragging a text selection out of a dialog can close it.
- Publish the pages Home, About us, Contact us, Terms, Privacy, Shipping and Returns. They have no content yet, so the API refuses.
- Run the API's integration tests once more before merging.
