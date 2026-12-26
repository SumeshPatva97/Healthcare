# Performance Strategy

## 1. Limits

Measured like the [baseline](FRONTEND_AUDIT.md#4-speed-before-the-redesign).

| Measure | Limit |
|---|---|
| Largest content | 2.5 s on every page |
| Layout shift | 0.05 |
| JavaScript of a page without 3D | At most 25 kB more than before |
| 3D code | Only on pages with a scene, and only after the page is ready |

## 2. Quality levels

| Level | For | Scene |
|---|---|---|
| High | Strong desktop graphics | Up to 2x pixels, 120 particles, clear glass, soft shadows |
| Balanced | Normal laptops, strong phones | Up to 1.5x pixels, 60 particles |
| Low | Weaker phones | 1x pixels, simpler shapes, 24 particles, no shadows |
| Static | No WebGL 2, software drawing, reduced motion, data saver, very little memory | Still picture, no 3D code is loaded |

The first choice combines what the browser can tell: WebGL 2 and its limits, the kind of renderer, memory, processor cores, screen and pointer. The device's name is never used. Then the scene watches its own speed: if it cannot hold about 40 frames per second it goes one level down, in the end to the still picture. Visitors can choose a level themselves at the bottom of the page.

## 3. Rules

- The still picture is part of the server's HTML and keeps its place, so the scene causes no layout shift.
- Three.js loads when the browser is idle after the page has loaded.
- A canvas that leaves the page frees its geometry, materials and textures.
- No post-processing. The look comes from light and material.
- Product photos stay normal images, with their size given.
