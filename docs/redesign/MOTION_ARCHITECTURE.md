# Motion Architecture

## 1. Tools

| Tool | Decision | Reason |
|---|---|---|
| Three.js, React Three Fiber | Used | The scenes |
| Drei | Used for three helpers: orbit controls, soft shadows, speed watch | Written and tested by others |
| GSAP with ScrollTrigger | Used for the scroll story only | Ties one timeline to the scroll position |
| React `<ViewTransition>` | Used for page changes and the product picture | Already in React 19.3 |
| CSS | Everything else: reveal, hover, drawers, feedback | No JavaScript, stops with one rule |
| Motion for React | Not used | Would do again what CSS and `<ViewTransition>` do, for about 40 kB |
| Theatre.js, Spline | Not used | An editor for timelines is not needed for one timeline. Spline adds its own runtime and loads from another company |

## 2. Layers

```text
components/immersive/*   sections of the homepage: normal HTML from the server
components/motion/*      small parts for the browser: tilt, pause button, quality choice
lib/quality.ts           decides the quality level. Imports nothing from Three.js
three/*                  everything with Three.js. Loaded later with next/dynamic
```

Nothing outside `three/` imports Three.js. ESLint enforces it.

## 3. The journey

One canvas stands still behind the opening, the categories and the story, using `position: sticky`. The page scrolls as always: nothing is pinned by script and nothing holds the scroll back. ScrollTrigger moves a small "pose" object (place, turn, lid, spread, light), and the scene reads it in each frame.

## 4. Rules

- With `prefers-reduced-motion`, there is no scene, no reveal and no transition: the still picture is shown.
- "Pause motion" stops everything that moves by itself, and is remembered.
- A scene draws only while it is on screen and the tab is open.
- Reveal effects use scroll-driven CSS. A browser without it shows the content at once, so nothing stays hidden.
- Movement is never the only sign of a change. Texts and `role="status"` stay.
