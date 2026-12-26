"use client";

import dynamic from "next/dynamic";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ART_NAMES, type ArtName } from "@/lib/art";
import { START } from "@/three/journey-pose";

const ArtScene = dynamic(() => import("@/three/art-scene"), { ssr: false });
const JourneyScene = dynamic(() => import("@/three/journey-scene"), { ssr: false });

const SampleScene = dynamic(() => import("@/three/sample-scene"), { ssr: false });

/** Pictures for the sample products of the local database, each from the front and from close by. */
const SAMPLES = ["whey-protein", "plant-protein", "vitamin-c-tablets", "omega-3-capsules", "ashwagandha-tablets", "triphala-powder", "peanut-butter", "rolled-oats"].flatMap((name) => [name, `${name}-close`]);
const CHOICES: string[] = [...ART_NAMES, "opening", ...SAMPLES];

export function SceneMaker() {
  const [name, setName] = useState("jar");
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
      <h1 className="headline text-4xl">Still pictures of the scenes</h1>
      <div className="flex flex-wrap gap-3">{CHOICES.map((choice) => <Button key={choice} variant={choice === name ? "primary" : "secondary"} onClick={() => setName(choice)}>{choice}</Button>)}</div>
      <div ref={frame} className={name === "opening" || SAMPLES.includes(name) ? "size-[800px]" : "size-[640px]"}>{name === "opening" ? <JourneyScene key={name} quality="high" goal={goal} keep /> : SAMPLES.includes(name) ? <SampleScene key={name} name={name} /> : <ArtScene key={name} name={name as ArtName} />}</div>
      <Button onClick={save}>Save picture</Button>
    </div>
  );
}
