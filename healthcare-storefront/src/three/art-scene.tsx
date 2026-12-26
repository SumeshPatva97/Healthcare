"use client";

import type { ReactNode } from "react";
import type { ArtName } from "@/lib/art";
import { Capsule, COLOURS, Glass, Gold, Jar, Leaf, makeLeaf, makePebble, makeSeed, roundness, useShape } from "./objects";
import { Stage } from "./stage";

const QUALITY = "high";
const STEPS = roundness(QUALITY);
type Place = { position: [number, number, number]; rotation?: [number, number, number]; scale?: number };

const Leaves = ({ places }: { places: Place[] }) => {
  const leaf = useShape(makeLeaf, STEPS);
  return places.map((place, index) => <mesh key={index} geometry={leaf} {...place}><Leaf /></mesh>);
};
const Seeds = ({ places, colour = COLOURS.seed }: { places: Place[]; colour?: string }) => {
  const seed = useShape(makeSeed, STEPS);
  return places.map((place, index) => <mesh key={index} geometry={seed} {...place}><meshStandardMaterial color={colour} roughness={0.45} /></mesh>);
};
const Pebble = ({ colour, ...place }: Place & { colour: string }) => {
  const pebble = useShape(makePebble, STEPS);
  return <group {...place}><mesh geometry={pebble} rotation-z={Math.PI / 2} scale={[0.62, 1, 0.9]}><meshPhysicalMaterial color={colour} roughness={0.42} clearcoat={0.35} /></mesh></group>;
};

/** A heap: rings that get smaller towards the top. */
const heap = (count: number, wide: number, size: number): Place[] =>
  Array.from({ length: count }, (_, index) => {
    const part = index / count;
    const angle = index * 2.4;
    const away = Math.sqrt(1 - part) * wide * (0.55 + 0.45 * Math.abs(Math.sin(index * 7.3)));
    return { position: [Math.cos(angle) * away, part * wide * 0.72 - 1.05, Math.sin(angle) * away * 0.8], rotation: [index * 1.7, index * 2.9, index * 0.8], scale: size * (0.85 + 0.3 * Math.abs(Math.sin(index * 3.1))) };
  });
const bowl = <mesh position={[0, -1.35, 0]}><cylinderGeometry args={[1.35, 0.8, 0.75, STEPS]} /><Glass quality="balanced" /></mesh>;
const ring = <mesh position={[0, -0.97, 0]} rotation-x={Math.PI / 2}><torusGeometry args={[1.35, 0.035, 16, STEPS]} /><Gold /></mesh>;

const ART: Record<ArtName, () => ReactNode> = {
  jar: () => (
    <group position={[0, -1.5, 0]} rotation={[0.08, -0.35, 0]} scale={1.08}>
      <Jar quality={QUALITY} />
      <Seeds places={heap(26, 0.7, 1.4).map((place) => ({ ...place, position: [place.position[0] + 1.25, place.position[1] + 1.12, place.position[2] + 0.9] }))} />
    </group>
  ),
  capsules: () => heap(24, 1.35, 1.1).map((place, index) => <Capsule key={index} quality={QUALITY} colour={index % 3 ? COLOURS.amber : "#2f9c6d"} {...place} />),
  bowl: () => (
    <>
      {bowl}{ring}
      <Seeds places={heap(120, 1.12, 1.7).map((place) => ({ ...place, position: [place.position[0], place.position[1] + 0.12, place.position[2]] }))} colour="#d7b27a" />
      <Leaves places={[{ position: [1.15, 0.05, 0.75], rotation: [-0.5, 0.4, -0.9], scale: 0.55 }]} />
    </>
  ),
  mortar: () => (
    <>
      {bowl}{ring}
      <mesh position={[0.55, 0.12, 0.1]} rotation={[0.15, 0, -0.5]}><capsuleGeometry args={[0.2, 2, 12, STEPS]} /><Gold /></mesh>
      <Leaves places={[{ position: [-0.55, 0.05, 0.3], rotation: [0.2, 0.5, 0.5], scale: 0.95 }, { position: [-0.1, 0.35, -0.3], rotation: [0, -0.2, 0.1], scale: 1.05 }, { position: [-1.2, -0.7, 0.8], rotation: [-0.9, 0.5, 1.1], scale: 0.6 }]} />
    </>
  ),
  leaves: () => (
    <Leaves places={[-1.05, -0.62, -0.2, 0.2, 0.62, 1.05].map((angle, index) => ({ position: [Math.sin(angle) * 1.05, Math.cos(angle) * 1.15 - 0.75, index % 2 ? 0.25 : -0.15], rotation: [0.1, angle * -0.4, -angle], scale: 1.05 - Math.abs(angle) * 0.2 }))} />
  ),
  stones: () => (
    <>
      <Pebble colour="#dcd3bd" position={[0, -1.15, 0]} scale={1.35} />
      <Pebble colour="#2f6b50" position={[0.08, -0.38, 0]} rotation={[0, 0.5, 0.05]} scale={0.98} />
      <Pebble colour={COLOURS.gold} position={[-0.04, 0.2, 0]} rotation={[0, 1, -0.05]} scale={0.66} />
      <Leaves places={[{ position: [0.15, 0.95, 0], rotation: [0.1, 0.4, -0.25], scale: 0.6 }]} />
    </>
  ),
};

/** One of the still pictures, ready to be saved. */
export default function ArtScene({ name }: { name: ArtName }) {
  return <Stage quality={QUALITY} keep camera={{ position: [0, 0.9, 9.5], fov: 26 }}>{ART[name]()}</Stage>;
}
