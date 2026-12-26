import type { ThreeElements } from "@react-three/fiber";
import { useEffect, useMemo, type Ref } from "react";
import {
  CanvasTexture, CapsuleGeometry, Color, DoubleSide, ExtrudeGeometry, Float32BufferAttribute, LatheGeometry, PlaneGeometry, RepeatWrapping, Shape, SphereGeometry, SRGBColorSpace, Vector2, type BufferGeometry, type Group, type Texture,
} from "three";
import { toCreasedNormals } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Quality } from "@/lib/quality";

/** Steps around a round shape. */
export const roundness = (quality: Quality) => ({ static: 48, low: 48, balanced: 80, high: 128 })[quality];

export const COLOURS = { glass: "#12664a", gold: "#d8b56b", ivory: "#f3ecd9", leaf: "#4f8f5c", leafDark: "#1f5b3c", seed: "#b98a4a", amber: "#e0a13d" };

/** A shape that frees its memory on the graphics card when it is no longer used. The maker must stand outside the component. */
export function useShape<T extends BufferGeometry | Texture>(make: (steps: number) => T, steps = 0): T {
  const shape = useMemo(() => make(steps), [make, steps]);
  useEffect(() => () => shape.dispose(), [shape]);
  return shape;
}

const curve = (points: [number, number][]) => points.map(([x, y]) => new Vector2(x, y));
/** A rounded corner from one direction to the other. */
const corner = (x: number, y: number, radius: number, from: number, to: number, steps = 8): [number, number][] =>
  Array.from({ length: steps + 1 }, (_, index) => {
    const angle = from + ((to - from) * index) / steps;
    return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
  });

const { PI } = Math;
/** The jar stands on zero, is 2.5 high and 2 wide. */
export const makeJar = (steps: number) =>
  new LatheGeometry(curve([[0, 0.04], ...corner(0.86, 0.14, 0.14, -PI / 2, 0), ...corner(0.72, 1.98, 0.28, 0, PI / 2), [0.7, 2.3], [0.7, 2.5], [0.62, 2.5], [0.62, 2.2]]), steps);

/** A lid with fine ridges for the fingers. */
export function makeLid(steps: number) {
  const outline = new Shape();
  const count = Math.min(steps, 96) * 4;
  for (let index = 0; index <= count; index++) {
    const angle = (index / count) * PI * 2;
    const radius = 0.79 + 0.012 * Math.cos(angle * 64);
    if (index) outline.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius);
    else outline.moveTo(radius, 0);
  }
  const lid = new ExtrudeGeometry(outline, { depth: 0.36, bevelEnabled: true, bevelSize: 0.035, bevelThickness: 0.045, bevelSegments: 4, curveSegments: 4 });
  lid.rotateX(-PI / 2);
  lid.translate(0, 0.05, 0);
  // Smooth over the fine steps, sharp at the edges.
  const smooth = toCreasedNormals(lid, 0.6);
  lid.dispose();
  return smooth;
}

/** The label goes all around, a hair outside the jar. */
export const makeLabel = (steps: number) => new LatheGeometry(curve([[1.006, 0.42], [1.006, 1.72]]), steps);

export function makeLeaf(steps: number) {
  const leaf = new PlaneGeometry(1, 2, 10, Math.max(10, Math.round(steps / 5)));
  const place = leaf.attributes.position!;
  const colours: number[] = [];
  const [light, dark, mixed] = [new Color(COLOURS.leaf), new Color(COLOURS.leafDark), new Color()];
  for (let index = 0; index < place.count; index++) {
    const along = (place.getY(index) + 1) / 2;
    const across = place.getX(index) * 2;
    const width = Math.sin(PI * along ** 0.8) ** 0.85 * 0.44;
    const side = Math.abs(across);
    // A fold along the middle and a soft bend from end to end.
    place.setXYZ(index, across * width, (along - 0.5) * 2, side * width * 0.42 - (along - 0.45) ** 2 * 0.75);
    mixed.copy(dark).lerp(light, 0.25 + 0.75 * side ** 0.6 + 0.12 * Math.sin((along * 9 - side * 2) * PI));
    colours.push(mixed.r, mixed.g, mixed.b);
  }
  leaf.setAttribute("color", new Float32BufferAttribute(colours, 3));
  leaf.computeVertexNormals();
  return leaf;
}

/** Half a capsule. The other half is the same shape, turned over and a little narrower. */
export function makeHalfCapsule(steps: number) {
  const round = Math.max(16, Math.round(steps / 3));
  return new LatheGeometry(curve([[0.17, 0], [0.17, 0.26], ...corner(0, 0.26, 0.17, 0, PI / 2, 8)]), round);
}
export const makeSeed = (steps: number) => new SphereGeometry(0.1, Math.round(steps / 5), Math.round(steps / 8)).scale(0.62, 1.25, 0.45);
export const makePebble = (steps: number) => new CapsuleGeometry(0.5, 0.35, 8, Math.round(steps / 2));

/** The label: our name and a thin leaf. It names no product, because the jar is not one. */
export function drawLabel(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 2048;
  canvas.height = 426;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = COLOURS.ivory;
  pen.fillRect(0, 0, 2048, 426);
  pen.fillStyle = "#b08a3c";
  for (const y of [26, 394]) pen.fillRect(0, y, 2048, 5);
  pen.textAlign = "center";
  for (const middle of [512, 1536]) {
    pen.fillStyle = "#12382a";
    pen.font = '400 150px "Instrument Serif", Georgia, serif';
    pen.fillText("Healtheasy", middle, 262);
    pen.fillStyle = "#6d5a2c";
    pen.font = '600 34px "Manrope Variable", sans-serif';
    pen.fillText("Everyday health, clearly explained", middle, 330);
    pen.strokeStyle = "#2f7a55";
    pen.lineWidth = 5;
    pen.beginPath();
    pen.moveTo(middle, 128);
    pen.quadraticCurveTo(middle - 44, 96, middle, 58);
    pen.quadraticCurveTo(middle + 44, 96, middle, 128);
    pen.lineTo(middle, 78);
    pen.stroke();
  }
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  texture.wrapS = RepeatWrapping;
  texture.anisotropy = 8;
  return texture;
}

export function Glass({ quality }: { quality: Quality }) {
  // Looking through real glass draws the scene twice, so only strong graphics do it.
  return quality === "high" ? (
    <meshPhysicalMaterial color={COLOURS.glass} roughness={0.08} metalness={0} clearcoat={1} clearcoatRoughness={0.05} transmission={0.72} thickness={1.4} ior={1.45} attenuationColor="#0b5a3e" attenuationDistance={1.1} envMapIntensity={1.1} side={DoubleSide} />
  ) : (
    <meshPhysicalMaterial color={COLOURS.glass} roughness={0.16} metalness={0.1} clearcoat={1} clearcoatRoughness={0.08} envMapIntensity={1.25} />
  );
}
export const Gold = () => <meshStandardMaterial color={COLOURS.gold} metalness={1} roughness={0.24} envMapIntensity={1.15} />;
export const Leaf = () => <meshStandardMaterial vertexColors side={DoubleSide} roughness={0.5} envMapIntensity={0.7} />;

export function Jar({ quality, lid }: { quality: Quality; /** The lid is moved by the scene. */ lid?: Ref<Group> }) {
  const steps = roundness(quality);
  const [body, cap, wrap, print] = [useShape(makeJar, steps), useShape(makeLid, steps), useShape(makeLabel, steps), useShape(drawLabel)];
  return (
    <group>
      <mesh geometry={body}><Glass quality={quality} /></mesh>
      {/* The seam of the label is at the back. */}
      <mesh geometry={wrap} rotation-y={-PI / 2}><meshStandardMaterial map={print} roughness={0.55} envMapIntensity={0.55} /></mesh>
      <group ref={lid} position-y={2.28}><mesh geometry={cap}><Gold /></mesh></group>
    </group>
  );
}

export function Capsule({ quality, colour = COLOURS.amber, ...place }: { quality: Quality; colour?: string } & ThreeElements["group"]) {
  const steps = roundness(quality);
  const half = useShape(makeHalfCapsule, steps);
  return (
    <group {...place}>
      <mesh geometry={half}><meshPhysicalMaterial color={colour} roughness={0.12} clearcoat={1} clearcoatRoughness={0.05} side={DoubleSide} /></mesh>
      <mesh geometry={half} rotation-x={PI} scale={0.965} position-y={0.03}><meshPhysicalMaterial color={COLOURS.ivory} roughness={0.18} clearcoat={0.8} side={DoubleSide} /></mesh>
    </group>
  );
}
