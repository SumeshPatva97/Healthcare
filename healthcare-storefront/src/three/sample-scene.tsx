"use client";

import { useMemo, type ReactNode } from "react";
import { BoxGeometry, CanvasTexture, LatheGeometry, SRGBColorSpace, Vector2 } from "three";
import { Ceramic, COLOURS, Coral, Leaf, makeJar, makeLabel, makeLeaf, makeLid, makeSeed, roundness, useShape } from "./objects";
import { Stage } from "./stage";

// Pictures for the sample products of the local database. Each pack says SAMPLE, so nobody takes it for a real one.

const STEPS = roundness("high");
const { cream, forest, coral } = COLOURS;
type Print = { name: string; paper: string; ink: string; line: string };
type Place = { position: [number, number, number]; rotation?: [number, number, number]; scale?: number | [number, number, number] };

/** A label for the front. `share` is the part of its width that can be seen from there. */
function print({ name, paper, ink, line }: Print, width: number, height: number, share: number) {
  const canvas = Object.assign(document.createElement("canvas"), { width, height });
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = paper;
  pen.fillRect(0, 0, width, height);
  pen.fillStyle = line;
  for (const y of [height * 0.06, height * 0.925]) pen.fillRect(0, y, width, height * 0.014);
  pen.textAlign = "center";
  const lines = name.split("|");
  const room = width * share;
  let size = height * (lines.length > 1 ? 0.27 : 0.34);
  const font = () => (pen.font = `400 ${size}px "Instrument Serif", Georgia, serif`);
  for (font(); Math.max(...lines.map((text) => pen.measureText(text).width)) > room; font()) size *= 0.95;
  pen.fillStyle = ink;
  lines.forEach((text, index) => pen.fillText(text, width / 2, height * 0.56 + (index - (lines.length - 1) / 2) * size * 0.95 + size * 0.2));
  pen.fillStyle = line;
  pen.font = `700 ${height * 0.075}px "Manrope Variable", sans-serif`;
  pen.letterSpacing = `${height * 0.02}px`;
  pen.fillText("SAMPLE", width / 2, height * 0.2);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
}
const usePrint = (label: Print, width: number, height: number, share: number) => useMemo(() => print(label, width, height, share), [label, width, height, share]);

function Tub({ label, body = cream, lid = coral }: { label: Print; body?: string; lid?: string }) {
  const [jar, cap, wrap, map] = [useShape(makeJar, STEPS), useShape(makeLid, STEPS), useShape(makeLabel, STEPS), usePrint(label, 2048, 421, 0.27)];
  return (
    <group>
      <mesh geometry={jar}><Ceramic colour={body} /></mesh>
      <mesh geometry={wrap} rotation-y={Math.PI}><meshStandardMaterial map={map} roughness={0.6} envMapIntensity={0.5} /></mesh>
      <mesh geometry={cap} position-y={2.28}><Coral colour={lid} /></mesh>
    </group>
  );
}

const makeBottle = (steps: number) => {
  const line: [number, number][] = [[0, 0.02], [0.62, 0.02], [0.7, 0.06], [0.72, 0.14], [0.72, 1.62]];
  for (let step = 1; step <= 10; step++) line.push([0.72 - 0.3 * Math.sin((step / 10) * Math.PI / 2) ** 2, 1.62 + 0.36 * (step / 10)]);
  return new LatheGeometry([...line, [0.42, 2.15]].map(([x, y]) => new Vector2(x, y)), steps);
};
const makeBottleLabel = (steps: number) => new LatheGeometry([new Vector2(0.727, 0.32), new Vector2(0.727, 1.52)], steps);

function Bottle({ label, body = cream, lid = coral }: { label: Print; body?: string; lid?: string }) {
  const [bottle, cap, wrap, map] = [useShape(makeBottle, STEPS), useShape(makeLid, STEPS), useShape(makeBottleLabel, STEPS), usePrint(label, 2048, 538, 0.27)];
  return (
    <group scale={1.12}>
      <mesh geometry={bottle}><Ceramic colour={body} /></mesh>
      <mesh geometry={wrap} rotation-y={Math.PI}><meshStandardMaterial map={map} roughness={0.6} envMapIntensity={0.5} /></mesh>
      <mesh geometry={cap} position-y={1.98} scale={[0.66, 0.95, 0.66]}><Coral colour={lid} /></mesh>
    </group>
  );
}

/** A bag that stands on its bottom and gets flat towards the top. */
function makePouch() {
  const bag = new BoxGeometry(1.9, 2.6, 0.9, 24, 32, 8);
  const place = bag.attributes.position!;
  for (let index = 0; index < place.count; index++) {
    const [x, y, z] = [place.getX(index), place.getY(index), place.getZ(index)];
    const up = (y + 1.3) / 2.6;
    const belly = 0.35 + 0.65 * Math.cos((x / 1.9) * Math.PI * 0.92) ** 0.6;
    place.setXYZ(index, x * (1 + 0.03 * Math.sin(up * 9)), up * 2.6, z * belly * Math.max(0.04, 1 - up ** 2.2) + 0.012 * Math.sin(x * 9 + up * 14));
  }
  bag.computeVertexNormals();
  return bag;
}
function Pouch({ label }: { label: Print }) {
  const [bag, map] = [useShape(makePouch, 0), usePrint(label, 1024, 1400, 0.78)];
  return (
    <mesh geometry={bag}>
      {[0, 1, 2, 3, 5].map((side) => <meshStandardMaterial key={side} attach={`material-${side}`} color={label.paper} roughness={0.5} />)}
      <meshStandardMaterial attach="material-4" map={map} roughness={0.5} envMapIntensity={0.7} />
    </mesh>
  );
}

/** Many of the same small thing in a round heap on the ground. */
const heap = (count: number, wide: number, high: number, at: [number, number, number], scale: number): Place[] =>
  Array.from({ length: count }, (_, index) => {
    const part = index / count;
    const away = Math.sqrt(1 - part) * wide * (0.5 + 0.5 * Math.abs(Math.sin(index * 7.3)));
    return { position: [at[0] + Math.cos(index * 2.4) * away, at[1] + 0.08 + part * high, at[2] + Math.sin(index * 2.4) * away], rotation: [index * 1.7, index * 2.9, index * 0.8], scale: scale * (0.9 + 0.2 * Math.abs(Math.sin(index * 3.1))) };
  });
const flat = (count: number, at: [number, number, number], spread: number): Place[] =>
  Array.from({ length: count }, (_, index) => ({ position: [at[0] + Math.sin(index * 2.1) * spread * (0.35 + (index % 3) * 0.3), at[1] + 0.07 + (index % 4 === 3 ? 0.13 : 0), at[2] + Math.cos(index * 2.1) * spread * (0.35 + (index % 3) * 0.3)], rotation: [index % 4 === 3 ? 0.25 : 0, index, 0] }));

const Tablets = ({ places, colour }: { places: Place[]; colour: string }) => places.map((place, index) => <mesh key={index} {...place}><cylinderGeometry args={[0.17, 0.17, 0.11, 40]} /><meshPhysicalMaterial color={colour} roughness={0.45} clearcoat={0.4} /></mesh>);
const Softgels = ({ places, colour }: { places: Place[]; colour: string }) => places.map((place, index) => <mesh key={index} {...place}><capsuleGeometry args={[0.11, 0.17, 12, 28]} /><meshPhysicalMaterial color={colour} roughness={0.08} clearcoat={1} envMapIntensity={1.3} /></mesh>);
const Peas = ({ places, colour }: { places: Place[]; colour: string }) => places.map((place, index) => <mesh key={index} {...place}><sphereGeometry args={[0.11, 24, 18]} /><meshStandardMaterial color={colour} roughness={0.55} /></mesh>);
const Seeds = ({ places, colour }: { places: Place[]; colour: string }) => {
  const seed = useShape(makeSeed, STEPS);
  return places.map((place, index) => <mesh key={index} geometry={seed} {...place}><meshStandardMaterial color={colour} roughness={0.6} /></mesh>);
};
const Leaves = ({ places }: { places: Place[] }) => {
  const leaf = useShape(makeLeaf, STEPS);
  return places.map((place, index) => <mesh key={index} geometry={leaf} {...place}><Leaf /></mesh>);
};
const Bowl = ({ at, colour, children }: { at: [number, number, number]; colour: string; children?: ReactNode }) => (
  <group position={at}><mesh position-y={0.26}><cylinderGeometry args={[0.66, 0.38, 0.52, 80]} /><Ceramic colour={colour} /></mesh>{children}</group>
);
const Powder = ({ colour }: { colour: string }) => <mesh position-y={0.5} scale={[1, 0.52, 1]}><sphereGeometry args={[0.61, 64, 32, 0, Math.PI * 2, 0, Math.PI / 2]} /><meshStandardMaterial color={colour} roughness={1} envMapIntensity={0.4} /></mesh>;

const dark = (name: string): Print => ({ name, paper: forest, ink: cream, line: "#ffb09a" });
const bright = (name: string): Print => ({ name, paper: coral, ink: "#10231a", line: "#10231a" });
const pale = (name: string): Print => ({ name, paper: cream, ink: forest, line: "#b5431f" });
const LABELS = { whey: dark("Whey|Protein"), plant: pale("Plant|Protein"), c: bright("Vitamin C"), omega: dark("Omega 3"), ashwagandha: pale("Ashwa-|gandha"), triphala: bright("Triphala"), peanut: dark("Peanut|Butter"), oats: dark("Rolled|Oats") };

type Scene = { stand: string; draw: () => ReactNode };
const SAND = "#e2d3b5";
const SCENES: Record<string, Scene> = {
  "whey-protein": { stand: coral, draw: () => <><group position-x={-0.35}><Tub label={LABELS.whey} /></group><Bowl at={[1.2, 0, 0.85]} colour={forest}><Powder colour="#9a6a4a" /></Bowl></> },
  "plant-protein": { stand: SAND, draw: () => <><group position-x={-0.3}><Tub label={LABELS.plant} body={forest} /></group><Peas colour="#86b35c" places={heap(46, 0.5, 0.42, [1.1, 0, 0.85], 1)} /></> },
  "vitamin-c-tablets": { stand: forest, draw: () => <><group position-x={-0.35}><Bottle label={LABELS.c} /></group><Tablets colour="#ffa24d" places={flat(9, [0.95, 0, 0.75], 0.55)} /></> },
  "omega-3-capsules": { stand: coral, draw: () => <><group position-x={-0.35}><Bottle label={LABELS.omega} lid={cream} /></group><Softgels colour="#f0a429" places={heap(26, 0.52, 0.42, [1.0, 0.03, 0.8], 1)} /></> },
  "ashwagandha-tablets": { stand: SAND, draw: () => <><Leaves places={[{ position: [0.75, 1.1, -0.65], rotation: [0, -0.3, -0.45], scale: 1.05 }, { position: [-1.15, 1.0, -0.65], rotation: [0, 0.3, 0.5], scale: 0.95 }]} /><group position-x={-0.2}><Bottle label={LABELS.ashwagandha} body={forest} /></group><Tablets colour="#b9a27a" places={flat(7, [1.0, 0, 0.8], 0.5)} /></> },
  "triphala-powder": { stand: forest, draw: () => <><group position-x={-0.4} scale={0.92}><Tub label={LABELS.triphala} lid={forest} /></group><Bowl at={[1.1, 0, 0.85]} colour={cream}><Powder colour="#8b6b3f" /></Bowl><Leaves places={[{ position: [1.45, 0.75, 0.2], rotation: [0.1, -0.3, -0.5], scale: 0.6 }]} /></> },
  "peanut-butter": { stand: SAND, draw: () => <><group position-x={-0.3} scale={[1, 0.9, 1]}><Tub label={LABELS.peanut} body="#b5793f" /></group><Seeds colour="#cf9a5e" places={heap(34, 0.55, 0.36, [1.1, 0, 0.85], 1.7)} /></> },
  "rolled-oats": { stand: coral, draw: () => <><group position-x={-0.35}><Pouch label={LABELS.oats} /></group><Bowl at={[1.15, 0, 0.9]} colour={cream}><Seeds colour="#dcc08d" places={heap(80, 0.5, 0.3, [0, 0.44, 0], 1.25).map((place) => ({ ...place, scale: [1.5, 1.1, 0.7] }))} /></Bowl></> },
};

const makeShadow = () => {
  const canvas = Object.assign(document.createElement("canvas"), { width: 256, height: 256 });
  const pen = canvas.getContext("2d")!;
  const soft = pen.createRadialGradient(128, 128, 20, 128, 128, 128);
  soft.addColorStop(0, "rgba(20,35,25,0.42)");
  soft.addColorStop(1, "rgba(20,35,25,0)");
  pen.fillStyle = soft;
  pen.fillRect(0, 0, 256, 256);
  return new CanvasTexture(canvas);
};
const Shadow = ({ at, size }: { at: [number, number, number]; size: number }) => {
  const map = useShape(makeShadow);
  return <mesh position={at} rotation-x={-Math.PI / 2} renderOrder={1}><planeGeometry args={[size, size]} /><meshBasicMaterial map={map} transparent depthWrite={false} toneMapped={false} /></mesh>;
};

/** `<name>` is the front, `<name>-close` the same things from the side and nearer. */
export default function SampleScene({ name }: { name: string }) {
  const close = name.endsWith("-close");
  const scene = SCENES[name.replace(/-close$/, "")];
  if (!scene) return null;
  return (
    <Stage quality="high" light="light" keep camera={close ? { position: [1.7, 1.5, 6.9], fov: 26 } : { position: [0, 1.4, 9.7], fov: 26 }}>
      <color attach="background" args={[cream]} />
      <group position={close ? [-0.12, -1.12, 0] : [0, -1.12, 0]}>
        <mesh position-y={-0.16}><cylinderGeometry args={[2.05, 2.05, 0.3, 128]} /><meshStandardMaterial color={scene.stand} roughness={0.75} envMapIntensity={0.6} /></mesh>
        <Shadow at={[0, -0.32, 0.1]} size={6} />
        <Shadow at={[-0.3, 0.002, 0]} size={3.3} />
        <Shadow at={[1.1, 0.004, 0.85]} size={1.9} />
        {scene.draw()}
      </group>
    </Stage>
  );
}
