"use client";

import { useState } from "react";
import { useFormResult } from "./action-form";
import { Picture } from "./image";

export type PickerImage = { id: string; url: string; alt: string; width: number; height: number };
type ImagePickerProps = { name: string; legend: string; images: PickerImage[]; selected: string[]; multiple?: boolean };

/** Shows the latest images of the library. With several images, the numbers show the order. */
export function ImagePicker({ name, legend, images, selected, multiple = false }: ImagePickerProps) {
  const [chosen, setChosen] = useState(selected);
  const { fields } = useFormResult();
  const toggle = (id: string) => setChosen((all) => (all.includes(id) ? all.filter((item) => item !== id) : multiple ? [...all, id] : [id]));
  return (
    <fieldset>
      <legend className="mb-1.5 font-semibold">{legend}</legend>
      {images.length === 0 && <p className="text-muted">There are no images yet. Add one in the media library first.</p>}
      <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto">
        {images.map((image) => {
          const place = chosen.indexOf(image.id);
          return (
            <button
              key={image.id}
              type="button"
              aria-pressed={place >= 0}
              onClick={() => toggle(image.id)}
              className={`relative rounded-xl border-2 p-1 ${place >= 0 ? "border-accent" : "border-transparent hover:border-control"}`}
            >
              <Picture image={image} className="size-20" />
              {place >= 0 && <span aria-hidden className="absolute top-2 left-2 flex size-6 items-center justify-center rounded-full bg-accent text-sm font-bold text-on-accent">{multiple ? place + 1 : "✓"}</span>}
            </button>
          );
        })}
      </div>
      {fields?.[name] && <p className="mt-1.5 text-sm text-danger">{fields[name]}</p>}
      {chosen.map((id) => <input key={id} type="hidden" name={name} value={id} />)}
    </fieldset>
  );
}
