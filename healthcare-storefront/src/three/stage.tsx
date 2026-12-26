import { PerformanceMonitor } from "@react-three/drei/core/PerformanceMonitor";
import { Canvas } from "@react-three/fiber";
import { Component, useEffect, useRef, useState, type ReactNode } from "react";
import { limitQuality, oneLower, type Quality } from "@/lib/quality";
import { useMoving, useTheme } from "@/lib/use-quality";
import { Studio } from "./studio";

const PIXELS: Record<Quality, [number, number]> = { static: [1, 1], low: [0.75, 1.25], balanced: [1, 1.5], high: [1, 2] };

/** A mistake in a scene must never take the page with it. */
export class Guard extends Component<{ onFail: () => void; children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch() {
    this.props.onFail();
  }
  render() {
    return this.state.failed ? null : this.props.children;
  }
}

/** Whether the element can be seen: near the window, in a tab that is open. */
function useOnScreen() {
  const place = useRef<HTMLDivElement>(null);
  const [seen, setSeen] = useState(true);
  useEffect(() => {
    let near = true;
    const update = () => setSeen(near && !document.hidden);
    const watcher = new IntersectionObserver(([entry]) => {
      near = entry!.isIntersecting;
      update();
    }, { rootMargin: "10%" });
    watcher.observe(place.current!);
    document.addEventListener("visibilitychange", update);
    return () => {
      watcher.disconnect();
      document.removeEventListener("visibilitychange", update);
    };
  }, []);
  return [place, seen] as const;
}

type StageProps = {
  quality: Quality;
  children: ReactNode;
  camera?: { position: [number, number, number]; fov: number };
  /** The first picture is drawn, so the still one can go. */
  onReady?: () => void;
  onFail?: () => void;
  /** Always draws, also while motion is paused. For a viewer that people turn themselves. */
  interactive?: boolean;
  /** Keeps the drawing, so it can be saved as a picture. */
  keep?: boolean;
};

/** A canvas with studio light. It draws only while it can be seen, and lowers the quality when it cannot keep up. */
export function Stage({ quality, children, camera = { position: [0, 0, 11], fov: 30 }, onReady, onFail, interactive = false, keep = false }: StageProps) {
  const [place, seen] = useOnScreen();
  const theme = useTheme();
  const moving = useMoving();
  const giveUp = () => {
    limitQuality("static");
    onFail?.();
  };
  return (
    <div ref={place} className="size-full">
      <Guard onFail={giveUp}>
        <Canvas
          camera={camera}
          dpr={PIXELS[quality]}
          frameloop={!seen ? "never" : moving && !interactive ? "always" : "demand"}
          gl={{ alpha: true, antialias: true, powerPreference: quality === "high" ? "high-performance" : "default", preserveDrawingBuffer: keep }}
          onCreated={({ gl }) => {
            gl.domElement.addEventListener("webglcontextlost", giveUp);
            // After the first drawing is on screen.
            requestAnimationFrame(() => requestAnimationFrame(() => onReady?.()));
          }}
        >
          <Studio theme={theme} />
          {children}
          {moving && !interactive && <PerformanceMonitor bounds={() => [38, 1000]} iterations={8} flipflops={Infinity} onDecline={() => limitQuality(oneLower(quality))} />}
        </Canvas>
      </Guard>
    </div>
  );
}
