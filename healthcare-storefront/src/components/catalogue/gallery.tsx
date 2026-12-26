"use client";

import { useState } from "react";
import type { components } from "@/lib/api/schema";
import { ProductImage } from "./product-image";

export function Gallery({ images }: { images: components["schemas"]["Image"][] }) {
  const [chosen, setChosen] = useState(0);
  const image = images[chosen] ?? images[0];
  if (!image) return null;
  return (
    <section aria-label="Pictures" className="space-y-3">
      <div className="overflow-hidden rounded-2xl border border-line bg-raised">
        {/* A new key stops the previous picture from staying while the next one loads. */}
        <ProductImage key={image.id} image={image} priority />
      </div>
      {images.length > 1 && (
        <ul className="grid grid-cols-5 gap-2 sm:grid-cols-6">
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
