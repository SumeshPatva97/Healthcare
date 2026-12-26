"use client";

import { OrbitControls } from "@react-three/drei/core/OrbitControls";
import { useLoader, useThree } from "@react-three/fiber";
import { RotateCcw, ZoomIn, ZoomOut } from "lucide-react";
import { Suspense, useEffect, useMemo, useRef, useState, type ComponentRef } from "react";
import { Box3, Mesh, Vector3, type Material, type Object3D, type Texture } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Quality } from "@/lib/quality";
import { Guard, Stage } from "./stage";

const DISTANCE = 6;
const NEAREST = 3;
const FARTHEST = 9;

/** Frees what the model holds on the graphics card. */
function discard(model: Object3D) {
  model.traverse((part) => {
    if (!(part instanceof Mesh)) return;
    part.geometry.dispose();
    for (const material of [part.material].flat() as Material[]) {
      for (const value of Object.values(material)) if ((value as Texture | null)?.isTexture) (value as Texture).dispose();
      material.dispose();
    }
  });
}

/** Any model, in the middle and of the same size, whatever units it was made in. */
function Model({ url, onReady }: { url: string; onReady: () => void }) {
  const { scene } = useLoader(GLTFLoader, url);
  const invalidate = useThree((state) => state.invalidate);
  const { scale, position } = useMemo(() => {
    const box = new Box3().setFromObject(scene);
    const size = box.getSize(new Vector3());
    const scale = 2.6 / Math.max(size.x, size.y, size.z, 0.0001);
    return { scale, position: box.getCenter(new Vector3()).multiplyScalar(-scale) };
  }, [scene]);
  useEffect(() => {
    invalidate();
    onReady();
    return () => {
      discard(scene);
      useLoader.clear(GLTFLoader, url);
    };
  }, [scene, url, invalidate, onReady]);
  return <group position={position} scale={scale}><primitive object={scene} /></group>;
}

const VIEWS = [["Front", 0], ["Side", Math.PI / 2], ["Back", Math.PI]] as const;
type ProductViewerProps = { url: string; name: string; quality: Quality; onFail: () => void };

/** The real product to turn around: with the mouse, a finger or the buttons. */
export default function ProductViewer({ url, name, quality, onFail }: ProductViewerProps) {
  const controls = useRef<ComponentRef<typeof OrbitControls>>(null);
  const [ready, setReady] = useState(false);
  const [said, setSaid] = useState("");
  const done = useMemo(() => () => setReady(true), []);
  const place = (change: (position: Vector3) => void, words: string) => {
    const orbit = controls.current;
    if (!orbit) return;
    change(orbit.object.position);
    orbit.update();
    setSaid(words);
  };
  const turnTo = (angle: number, view: string) => place((position) => position.set(Math.sin(angle) * DISTANCE, 0.6, Math.cos(angle) * DISTANCE), `${view} view`);
  const zoom = (factor: number, words: string) => place((position) => position.setLength(Math.min(FARTHEST, Math.max(NEAREST, position.length() * factor))), words);
  return (
    <div role="group" aria-label={`3D view of ${name}`} className="relative flex aspect-square flex-col">
      {!ready && <p role="status" className="absolute inset-0 flex items-center justify-center text-muted">Loading the 3D view</p>}
      <div aria-hidden className="min-h-0 grow cursor-grab touch-pan-y active:cursor-grabbing">
        <Stage quality={quality} interactive camera={{ position: [0, 0.6, DISTANCE], fov: 32 }} onFail={onFail}>
          <Guard onFail={onFail}><Suspense><Model url={url} onReady={done} /></Suspense></Guard>
          <OrbitControls ref={controls} enablePan={false} enableDamping={false} minDistance={NEAREST} maxDistance={FARTHEST} />
        </Stage>
      </div>
      <div className="flex flex-wrap items-center justify-center gap-2 p-3">
        {VIEWS.map(([view, angle]) => <button key={view} type="button" onClick={() => turnTo(angle, view)} className="min-h-11 rounded-full border border-control bg-surface px-4 font-semibold hover:border-gold">{view}</button>)}
        <button type="button" onClick={() => zoom(0.8, "Closer")} aria-label="Closer" className="icon-button"><ZoomIn aria-hidden className="size-5" /></button>
        <button type="button" onClick={() => zoom(1.25, "Farther away")} aria-label="Farther away" className="icon-button"><ZoomOut aria-hidden className="size-5" /></button>
        <button type="button" onClick={() => turnTo(0, "Front")} aria-label="Back to the start" className="icon-button"><RotateCcw aria-hidden className="size-5" /></button>
      </div>
      <p role="status" className="sr-only">{said}</p>
    </div>
  );
}
