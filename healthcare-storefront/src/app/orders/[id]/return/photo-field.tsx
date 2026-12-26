"use client";

import { useId, useRef, useState } from "react";
import { useFormResult } from "@/components/ui/action-form";
import { addPhoto, removePhoto } from "./actions";
import { shrinkPhoto } from "./shrink-photo";

const MAX_PHOTOS = 6;
type Photo = { key: number; name: string; id?: string; problem?: string };

/** Adds each photo as soon as it is chosen, so a slow connection does not lose the whole form. Without JavaScript they are sent with it. */
export function PhotoField({ holder }: { holder: { id: string; key?: string } }) {
  const id = useId();
  const { fields, values } = useFormResult();
  const [photos, setPhotos] = useState<Photo[]>(() => (values?.photoIds ?? "").split(",").filter(Boolean).map((photoId, key) => ({ key, name: `Photo ${key + 1}`, id: photoId })));
  const nextKey = useRef(photos.length);
  const error = fields?.photoIds;
  const good = photos.filter(({ problem }) => !problem);
  const room = MAX_PHOTOS - good.length;

  async function choose(files: File[]) {
    const chosen = files.slice(0, room).map((file) => ({ file, key: nextKey.current++ }));
    setPhotos((all) => [...all.filter(({ problem }) => !problem), ...chosen.map(({ file, key }) => ({ key, name: file.name }))]);
    // One after another: phones have little memory for several large pictures.
    for (const { file, key } of chosen) {
      const form = new FormData();
      form.set("photo", await shrinkPhoto(file));
      const result = await addPhoto(holder, form).catch(() => ({ problem: "This photo could not be sent. Check your connection and add it again." }));
      setPhotos((all) => all.map((photo) => (photo.key === key ? { ...photo, ...result } : photo)));
    }
  }

  function remove({ key, id: photoId }: Photo) {
    setPhotos((all) => all.filter((photo) => photo.key !== key));
    if (photoId) void removePhoto(holder, photoId);
  }

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block font-semibold">Photos</label>
      <input
        id={id}
        type="file"
        name="photos"
        accept="image/jpeg,image/png"
        multiple
        disabled={room <= 0}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-note`}
        onChange={({ target }) => {
          const files = [...(target.files ?? [])];
          target.value = "";
          void choose(files);
        }}
        className={`min-h-11 w-full rounded-xl border bg-surface px-3 py-2 text-ink ${error ? "border-danger" : "border-control"}`}
      />
      <p id={`${id}-note`} className={`mt-1.5 text-sm ${error ? "text-danger" : "text-muted"}`}>{error ?? `Show the problem and the batch number on the pack. JPEG or PNG, up to ${MAX_PHOTOS} photos.`}</p>
      <ul aria-live="polite" className="mt-2 divide-y divide-line">
        {photos.map((photo) => (
          <li key={photo.key} className="flex flex-wrap items-center justify-between gap-3 py-2">
            <span className="min-w-0 break-all">{photo.name}<span className={`block text-sm ${photo.problem ? "text-danger" : "text-muted"}`}>{photo.problem ?? (photo.id ? "Added" : "Adding")}</span></span>
            {(photo.id || photo.problem) && (
              <button type="button" onClick={() => remove(photo)} aria-label={`Remove ${photo.name}`} className="min-h-11 rounded-xl px-3 font-semibold text-danger hover:bg-raised">Remove</button>
            )}
          </li>
        ))}
      </ul>
      <input type="hidden" name="photoIds" value={good.flatMap(({ id: photoId }) => photoId ?? []).join(",")} />
      {good.some(({ id: photoId }) => !photoId) && <input type="hidden" name="adding" value="yes" />}
    </div>
  );
}
