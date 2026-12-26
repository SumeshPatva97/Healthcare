"use client";

import { Box, ChevronLeft, ChevronRight, Image as Photo } from "lucide-react";
import dynamic from "next/dynamic";
import { useState, useSyncExternalStore, ViewTransition } from "react";
import type { components } from "@/lib/api/schema";
import { canShow3D, subscribeToQuality } from "@/lib/quality";
import { useQuality } from "@/lib/use-quality";
import { ProductImage } from "./product-image";

const ProductViewer = dynamic(() => import("@/three/product-viewer"), { ssr: false, loading: () => <p role="status" className="flex aspect-square items-center justify-center text-muted">Loading the 3D view</p> });

type GalleryProps = { images: components["schemas"]["Image"][]; name: string; /** Shared with the picture on the card, which moves here. */ morph?: string; /** Address of the 3D model of this very product. */ model?: string | null };

export function Gallery({ images, name, morph, model }: GalleryProps) {
  const [chosen, setChosen] = useState(0);
  const [turning, setTurning] = useState(false);
  const [failed, setFailed] = useState(false);
  const quality = useQuality();
  const able = useSyncExternalStore(subscribeToQuality, canShow3D, () => false);
  const giveUp = () => {
    setTurning(false);
    setFailed(true);
  };
  const image = images[chosen] ?? images[0];
  if (!image) return null;
  const picture = <ProductImage key={image.id} image={image} priority />;
  const step = (by: number) => setChosen((chosen + by + images.length) % images.length);
  const arrow = "absolute top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-bar text-on-bar hover:text-bar-link";
  return (
    <section aria-label="Pictures" className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-line bg-raised">
        {/* A new key stops the previous picture from staying while the next one loads. */}
        {turning && model ? <ProductViewer url={model} name={name} quality={quality === "static" ? "low" : quality} onFail={giveUp} />
          : morph ? <ViewTransition name={morph} share="morph" default="none">{picture}</ViewTransition> : picture}
        {images.length > 1 && !turning && (
          <>
            <button type="button" onClick={() => step(-1)} aria-label="Previous picture" className={`${arrow} left-3`}><ChevronLeft aria-hidden className="size-6" /></button>
            <button type="button" onClick={() => step(1)} aria-label="Next picture" className={`${arrow} right-3`}><ChevronRight aria-hidden className="size-6" /></button>
          </>
        )}
      </div>
      {model && able && !failed && (
        <button type="button" onClick={() => setTurning(!turning)} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-control bg-surface px-5 font-semibold hover:border-gold">
          {turning ? <Photo aria-hidden className="size-5" /> : <Box aria-hidden className="size-5" />}{turning ? "Back to the photos" : "Turn it around in 3D"}
        </button>
      )}
      {failed && <p role="status" className="text-muted">The 3D view did not open, so here are the photos.</p>}
      {images.length > 1 && !turning && (
        <ul className="grid grid-cols-4 gap-3 md:grid-cols-3">
          {images.map((item, index) => (
            <li key={item.id}>
              <button
                type="button"
                onClick={() => setChosen(index)}
                aria-label={`Show picture ${index + 1} of ${images.length}`}
                aria-current={index === chosen ? "true" : undefined}
                className="min-h-11 w-full overflow-hidden rounded-xl border border-control bg-raised aria-[current=true]:border-accent aria-[current=true]:ring-2 aria-[current=true]:ring-accent"
              >
                <ProductImage image={item} alt="" />
              </button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
