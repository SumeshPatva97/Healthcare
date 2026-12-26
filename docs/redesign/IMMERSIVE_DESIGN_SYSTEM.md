# Immersive Design System

Source of the values: [`store-tokens.css`](../design-system/store-tokens.css). `node scripts/check-design.mjs` checks the copy in the store and the contrast of every pair of colours.

## 1. Character

Forest green `#23452F`, cream `#F5EDDC` and coral `#FF7A59`, chosen by the owner on 26 December 2026. One strong object on each screen, much space around it.

## 2. Colours

| Role | Dark (default) | Light |
|---|---|---|
| Background | Forest green | Cream |
| Surfaces | Darker and lighter forest | Lighter and darker cream |
| Action (`--pop`) | Coral with dark words | Coral with dark words |
| Detail (`--gold`) | Light coral, for small labels and prices | Deep coral |
| Text | Cream | Forest green |

Coral itself is never used for words on cream, because it cannot be read there. Red stays for errors.

## 3. Type

- Display: Instrument Serif, for the largest titles only.
- Everything else: Manrope. Prices, forms and labels are never set in the display face.

## 4. Glass

| Component | Use | Blur |
|---|---|---|
| `GlassHeader`, `GlassNavigation`, `GlassSearch` | The bar at the top | Yes, one layer |
| `GlassModal`, `GlassDrawer` | Quick view, cart | Yes, one layer |
| `GlassFloatingPanel` | Text over a 3D scene | Yes, small areas |
| `GlassCard`, `GlassProductCard`, `GlassSection`, `GlassButton` | Lists and sections | No. Same look from layered colours and edges, because blur on many elements is slow |

With "reduce transparency" or "more contrast" in the system settings, every glass surface becomes solid. Prices, forms and legal text always stand on a solid surface.

## 5. Rules

- Touch targets are at least 44 px. Focus is always visible.
- Checkout, cart and account use the colours and surfaces, without 3D or scroll effects.
- No text exists only inside a scene. Scenes are hidden from screen readers.
