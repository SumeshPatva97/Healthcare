"use client";

import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef, type RefObject } from "react";
import { BufferAttribute, BufferGeometry, MathUtils, type Group } from "three";
import { isMoving, type Quality } from "@/lib/quality";
import type { Pose } from "./journey-pose";
import { Capsule, COLOURS, Jar, Leaf, makeLeaf, makeSeed, roundness, useShape } from "./objects";
import { Stage } from "./stage";

type Kind = "leaf" | "capsule" | "seed";
/** Around the jar: [kind, angle, height, distance, size, inside the jar at first]. */
type Piece = [Kind, number, number, number, number, boolean];
const PIECES: Piece[] = [
  ["leaf", 0.5, 2.5, 1.75, 0.42, false], ["leaf", 3.5, 0.45, 1.8, 0.5, false], ["leaf", 2.3, 3.0, 1.35, 0.32, false],
  ["capsule", 5.6, 0.75, 1.65, 0.8, false], ["capsule", 2.75, 1.8, 1.7, 0.7, false], ["seed", 0.1, 1.6, 1.6, 1.2, false], ["seed", 4.3, 2.75, 1.5, 1.1, false],
  ["capsule", 0.9, 3.5, 0.9, 0.75, true], ["capsule", 3.1, 3.85, 0.85, 0.65, true], ["capsule", 5.2, 3.3, 1.2, 0.7, true],
  ["leaf", 1.9, 3.7, 1.3, 0.34, true], ["leaf", 4.4, 3.6, 1.15, 0.3, true],
  ["seed", 0.2, 3.9, 0.55, 1.3, true], ["seed", 2.2, 3.35, 0.7, 1.2, true], ["seed", 4.0, 4.05, 0.4, 1.4, true], ["seed", 5.9, 3.7, 1.35, 1.1, true], ["seed", 1.4, 3.15, 1.5, 1.2, true],
];
const DUST: Record<Quality, number> = { static: 0, low: 24, balanced: 60, high: 120 };

/** The same places on every visit, so the scene can be compared with its still picture. */
function scatter(count: number) {
  let seed = 7;
  const next = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const dust = new BufferGeometry();
  dust.setAttribute("position", new BufferAttribute(Float32Array.from({ length: count * 3 }, (_, index) => (next() - 0.5) * [15, 8, 6][index % 3]!), 3));
  return dust;
}

function Pieces({ quality, pose, time }: { quality: Quality; pose: RefObject<Pose>; time: RefObject<number> }) {
  const steps = roundness(quality);
  const [leaf, seed] = [useShape(makeLeaf, steps), useShape(makeSeed, steps)];
  const all = useRef<(Group | null)[]>([]);
  const pieces = quality === "low" ? PIECES.filter((_, index) => index % 2 === 0) : PIECES;
  useFrame(() => {
    const { open, spread } = pose.current;
    pieces.forEach(([, angle, height, distance, size, inside], index) => {
      const piece = all.current[index];
      if (!piece) return;
      // Each one starts a little after the one before.
      const out = inside ? MathUtils.smootherstep(open, index * 0.025, 0.55 + index * 0.025) : 1;
      const now = angle + time.current * 0.16 * (index % 2 ? 1 : 0.75);
      const away = distance * spread * out;
      piece.position.set(Math.cos(now) * away, MathUtils.lerp(1.3, height, out) + Math.sin(time.current * 0.9 + index * 2) * 0.07, Math.sin(now) * away);
      piece.rotation.set(time.current * 0.22 + index, time.current * 0.3 + index * 2, index * 1.3);
      piece.scale.setScalar(size * Math.max(out, 0.001));
      piece.visible = out > 0.01;
    });
  });
  return pieces.map(([kind], index) => (
    <group key={index} ref={(group) => void (all.current[index] = group)}>
      {kind === "leaf" && <mesh geometry={leaf}><Leaf /></mesh>}
      {kind === "seed" && <mesh geometry={seed}><meshStandardMaterial color={COLOURS.seed} roughness={0.5} /></mesh>}
      {kind === "capsule" && <Capsule quality={quality} />}
    </group>
  ));
}

function Dust({ quality, time }: { quality: Quality; time: RefObject<number> }) {
  const dust = useShape(scatter, DUST[quality]);
  const cloud = useRef<Group>(null);
  useFrame(() => {
    if (cloud.current) cloud.current.rotation.set(Math.sin(time.current * 0.06) * 0.08, time.current * 0.02, 0);
  });
  return (
    <group ref={cloud}><points geometry={dust}><pointsMaterial color={COLOURS.cream} size={0.028} transparent opacity={0.55} depthWrite={false} /></points></group>
  );
}

/** Follows the mouse a little. Fingers scroll, so they do not move the camera. */
function usePointer() {
  const pointer = useRef({ x: 0, y: 0 });
  useEffect(() => {
    const follow = ({ clientX, clientY, pointerType }: PointerEvent) => {
      if (pointerType === "mouse") pointer.current = { x: (clientX / innerWidth) * 2 - 1, y: (clientY / innerHeight) * 2 - 1 };
    };
    window.addEventListener("pointermove", follow, { passive: true });
    return () => window.removeEventListener("pointermove", follow);
  }, []);
  return pointer;
}

function Scene({ quality, goal }: { quality: Quality; goal: RefObject<Pose> }) {
  const [jar, lid] = [useRef<Group>(null), useRef<Group>(null)];
  const time = useRef(0);
  const first = useMemo<Pose>(() => ({ x: 0, y: 0, size: 1, turn: 0, tilt: 0, open: 0, spread: 1 }), []);
  const pose = useRef<Pose>(first);
  const started = useRef(false);
  const pointer = usePointer();
  const invalidate = useThree((state) => state.invalidate);

  // While motion is paused, only scrolling draws a new picture.
  useEffect(() => {
    const draw = () => invalidate();
    window.addEventListener("scroll", draw, { passive: true });
    return () => window.removeEventListener("scroll", draw);
  }, [invalidate]);

  useFrame(({ camera, viewport }, delta) => {
    const moving = isMoving();
    const step = Math.min(delta, 0.05);
    if (moving) time.current += step;
    const now = pose.current;
    for (const key of Object.keys(goal.current) as (keyof Pose)[]) {
      now[key] = started.current && moving ? MathUtils.damp(now[key], goal.current[key], 5, step) : goal.current[key];
    }
    // The entrance: the jar rises into its place.
    const enter = moving ? MathUtils.smootherstep(time.current, 0, 1.6) : 1;
    started.current = true;
    if (jar.current) {
      jar.current.position.set((now.x * viewport.width) / 2, now.y - 1.3 * now.size - (1 - enter) * 0.9 + Math.sin(time.current * 0.8) * 0.06, 0);
      jar.current.rotation.set(now.tilt, now.turn + Math.sin(time.current * 0.35) * 0.16 - (1 - enter) * 1.4, Math.sin(time.current * 0.5) * 0.02);
      jar.current.scale.setScalar(now.size * (0.86 + 0.14 * enter));
    }
    if (lid.current) {
      const lift = MathUtils.smootherstep(now.open, 0, 0.5);
      lid.current.position.set(lift * 0.55, 2.28 + lift * 0.95, 0);
      lid.current.rotation.set(0, now.open * 2, -lift * 0.5);
    }
    const { x, y } = moving ? pointer.current : { x: 0, y: 0 };
    camera.position.set(MathUtils.damp(camera.position.x, x * 0.7, 3, step), MathUtils.damp(camera.position.y, 0.35 - y * 0.35, 3, step), 11);
    camera.lookAt(0, 0, 0);
  });

  return (
    <>
      <group ref={jar}>
        <Jar quality={quality} lid={lid} />
        <Pieces quality={quality} pose={pose} time={time} />
      </group>
      <Dust quality={quality} time={time} />
    </>
  );
}

type JourneySceneProps = { quality: Quality; goal: RefObject<Pose>; onReady?: () => void; onFail?: () => void; keep?: boolean };

export default function JourneyScene({ goal, quality, ...stage }: JourneySceneProps) {
  return <Stage quality={quality} {...stage}><Scene quality={quality} goal={goal} /></Stage>;
}
