"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ART_NAMES, type ArtName } from "@/lib/art";
import { START } from "@/three/journey-pose";

const ArtScene = dynamic(() => import("@/three/art-scene"), { ssr: false });
const JourneyScene = dynamic(() => import("@/three/journey-scene"), { ssr: false });

const CHOICES = [...ART_NAMES, "opening"] as const;

export function SceneMaker() {
  const [name, setName] = useState<ArtName | "opening">("jar");
  const frame = useRef<HTMLDivElement>(null);
  const goal = useRef({ ...START, x: 0 });
  const save = () =>
    frame.current?.querySelector("canvas")?.toBlob((picture) => {
      if (!picture) return;
      const link = Object.assign(document.createElement("a"), { href: URL.createObjectURL(picture), download: `${name}.webp` });
      link.click();
      URL.revokeObjectURL(link.href);
    }, "image/webp", 0.86);
  return (
    <div className="space-y-6">
      <h1 className="display text-4xl">Still pictures of the scenes</h1>
      <div className="flex flex-wrap gap-3">{CHOICES.map((choice) => <Button key={choice} variant={choice === name ? "primary" : "secondary"} onClick={() => setName(choice)}>{choice}</Button>)}</div>
      <div ref={frame} className={name === "opening" ? "h-[800px] w-[800px]" : "size-[640px]"}>{name === "opening" ? <JourneyScene key={name} quality="high" goal={goal} keep /> : <ArtScene key={name} name={name} />}</div>
      <Button onClick={save}>Save picture</Button>
    </div>
  );
}
