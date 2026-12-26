import { useThree } from "@react-three/fiber";
import { useEffect, useMemo } from "react";
import { BackSide, BoxGeometry, Color, Mesh, MeshBasicMaterial, PMREMGenerator, Scene, type WebGLRenderer } from "three";
import type { Theme } from "@/lib/theme";

/** Lamps around the object: [colour, strength, width, height, position]. They are only seen as reflections. */
type Lamp = [string, number, number, number, [number, number, number]];
const LAMPS: Record<Theme, Lamp[]> = {
  dark: [
    ["#fff4dc", 9, 5, 8, [7, 5, 4]],
    ["#8ff0c9", 5, 3, 9, [-8, 2, -2]],
    ["#fff8ec", 14, 6, 2, [0, 9, 1]],
    ["#e6c27c", 6, 2, 7, [5, 1, -8]],
    ["#ffffff", 2.5, 8, 3, [-3, 1, 9]],
  ],
  light: [
    ["#fffaf0", 9, 6, 9, [7, 5, 4]],
    ["#e8fff5", 6, 4, 9, [-8, 3, -1]],
    ["#ffffff", 13, 8, 5, [0, 9, 1]],
    ["#f3d9a4", 5, 2, 7, [5, 1, -8]],
    ["#ffffff", 4, 9, 4, [-3, 1, 9]],
  ],
};
const WALLS: Record<Theme, string> = { dark: "#0a1c15", light: "#b9c0b2" };

/** Light and reflections of a photo studio, computed once. No picture has to be loaded for it. */
function lightStudio(renderer: WebGLRenderer, theme: Theme) {
  const room = new Scene();
  const box = new BoxGeometry(1, 1, 1);
  const wall = new Mesh(box, new MeshBasicMaterial({ color: WALLS[theme], side: BackSide }));
  wall.scale.setScalar(24);
  room.add(wall);
  for (const [colour, strength, width, height, position] of LAMPS[theme]) {
    const lamp = new Mesh(box, new MeshBasicMaterial({ color: new Color(colour).multiplyScalar(strength) }));
    lamp.position.set(...position);
    lamp.lookAt(0, 0, 0);
    lamp.scale.set(width, height, 0.1);
    room.add(lamp);
  }
  const generator = new PMREMGenerator(renderer);
  const target = generator.fromScene(room, 0.03);
  generator.dispose();
  box.dispose();
  room.traverse((item) => {
    if (item instanceof Mesh) (item.material as MeshBasicMaterial).dispose();
  });
  return target;
}

export function Studio({ theme }: { theme: Theme }) {
  const renderer = useThree(({ gl }) => gl);
  const target = useMemo(() => lightStudio(renderer, theme), [renderer, theme]);
  useEffect(() => () => target.dispose(), [target]);
  return (
    <>
      <primitive object={target.texture} attach="environment" dispose={null} />
      <directionalLight position={[4, 6, 5]} intensity={theme === "dark" ? 1.6 : 2.2} color="#fff3da" />
      <directionalLight position={[-6, 3, -4]} intensity={theme === "dark" ? 1.8 : 0.8} color="#9ff0cf" />
    </>
  );
}
