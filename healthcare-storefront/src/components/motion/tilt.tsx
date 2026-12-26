"use client";

import { useRef, type PointerEvent, type ReactNode } from "react";
import { isMoving } from "@/lib/quality";

/** Leans a little towards the mouse. Fingers and the keyboard get the same content without it. */
export function Tilt({ children, className = "", strength = 7 }: { children: ReactNode; className?: string; strength?: number }) {
  const place = useRef<HTMLDivElement>(null);
  const lean = (event: PointerEvent) => {
    const element = place.current;
    if (!element || event.pointerType !== "mouse" || !isMoving() || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const { left, top, width, height } = element.getBoundingClientRect();
    const [x, y] = [(event.clientX - left) / width - 0.5, (event.clientY - top) / height - 0.5];
    element.style.setProperty("--lean-x", `${(-y * strength).toFixed(2)}deg`);
    element.style.setProperty("--lean-y", `${(x * strength).toFixed(2)}deg`);
  };
  const rest = () => {
    place.current?.style.removeProperty("--lean-x");
    place.current?.style.removeProperty("--lean-y");
  };
  return <div ref={place} onPointerMove={lean} onPointerLeave={rest} className={`tilt ${className}`}>{children}</div>;
}
