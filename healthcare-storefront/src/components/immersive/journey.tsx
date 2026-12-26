"use client";

import dynamic from "next/dynamic";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { Quality } from "@/lib/quality";
import { useQuality } from "@/lib/use-quality";
import { posesFor, START, START_TALL, type Pose } from "@/three/journey-pose";

const JourneyScene = dynamic(() => import("@/three/journey-scene"), { ssr: false });

/** Runs when the page has loaded and the browser has nothing better to do. */
function whenIdle(run: () => void) {
  let idle = 0;
  const later = typeof requestIdleCallback === "function" ? () => (idle = requestIdleCallback(run, { timeout: 2500 })) : () => (idle = window.setTimeout(run, 300));
  if (document.readyState === "complete") later();
  else window.addEventListener("load", later, { once: true });
  return () => {
    window.removeEventListener("load", later);
    if (typeof cancelIdleCallback === "function") cancelIdleCallback(idle);
    else clearTimeout(idle);
  };
}

/** Ties the scroll position to the pose of the jar. The page itself scrolls as always. */
async function followScroll(journey: HTMLElement, goal: Pose) {
  const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
  gsap.registerPlugin(ScrollTrigger);
  const media = gsap.matchMedia();
  media.add({ tall: "(max-aspect-ratio: 1/1)", wide: "(min-aspect-ratio: 1/1)" }, ({ conditions }) => {
    const tall = conditions?.tall === true;
    let before: Pose = tall ? START_TALL : START;
    Object.assign(goal, before);
    // A section can be missing, so each one names its own pose.
    posesFor(tall).forEach((change, index) => {
      const trigger = journey.querySelector(`[data-scene="${index}"]`);
      if (!trigger) return;
      const after: Pose = { ...before, ...change };
      gsap.fromTo(goal, { ...before }, { ...after, ease: "power1.inOut", immediateRender: false, scrollTrigger: { trigger, start: "top 95%", end: "top 25%", scrub: true } });
      before = after;
    });
  });
  return () => media.revert();
}

/** One 3D scene that stands still behind several sections, while the reader scrolls through them. */
export function Journey({ children, still = false }: { children: ReactNode; /** Without 3D, for the preview in the admin panel. */ still?: boolean }) {
  const place = useRef<HTMLDivElement>(null);
  const goal = useRef<Pose>({ ...START });
  const [idle, setIdle] = useState(false);
  const [ready, setReady] = useState<Quality | null>(null);
  const chosen = useQuality();
  const quality: Quality = still ? "static" : chosen;
  const on = idle && quality !== "static";

  useEffect(() => (still ? undefined : whenIdle(() => setIdle(true))), [still]);
  useEffect(() => {
    if (!on) return;
    let stop: (() => void) | undefined;
    let gone = false;
    followScroll(place.current!, goal.current).then((end) => {
      if (gone) end();
      else stop = end;
    }).catch(() => undefined);
    return () => {
      gone = true;
      stop?.();
    };
  }, [on]);

  return (
    <div ref={place} data-live={on && ready === quality ? "" : undefined} className="group/journey relative">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        {on && <div className="sticky top-0 h-svh overflow-hidden opacity-0 transition-opacity duration-700 group-data-live/journey:opacity-100"><JourneyScene key={quality} quality={quality} goal={goal} onReady={() => setReady(quality)} onFail={() => setReady(null)} /></div>}
      </div>
      <div className="relative">{children}</div>
    </div>
  );
}
