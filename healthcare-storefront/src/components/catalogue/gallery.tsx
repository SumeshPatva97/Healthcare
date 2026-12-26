"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import { useState } from "react";
import type { components } from "@/lib/api/schema";
import { ProductImage } from "./product-image";

export function Gallery({ images }: { images: components["schemas"]["Image"][] }) {
  const [chosen, setChosen] = useState(0);
  const image = images[chosen] ?? images[0];
  if (!image) return null;
  const step = (by: number) => setChosen((chosen + by + images.length) % images.length);
  const arrow = "absolute top-1/2 inline-flex size-11 -translate-y-1/2 items-center justify-center rounded-full bg-bar text-on-bar hover:text-bar-link";
  return (
    <section aria-label="Pictures" className="space-y-3">
      <div className="relative overflow-hidden rounded-xl border border-line bg-raised">
        {/* A new key stops the previous picture from staying while the next one loads. */}
        <ProductImage key={image.id} image={image} priority />
        {images.length > 1 && (
          <>
            <button type="button" onClick={() => step(-1)} aria-label="Previous picture" className={`${arrow} left-3`}><ChevronLeft aria-hidden className="size-6" /></button>
            <button type="button" onClick={() => step(1)} aria-label="Next picture" className={`${arrow} right-3`}><ChevronRight aria-hidden className="size-6" /></button>
          </>
        )}
      </div>
      {images.length > 1 && (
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
