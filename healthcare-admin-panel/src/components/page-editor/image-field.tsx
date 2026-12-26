"use client";

import { useId, useState, type KeyboardEvent } from "react";
import { addImage, findImages } from "@/app/(app)/content/actions";
import { useFormResult } from "../ui/action-form";
import { Button } from "../ui/button";
import { Field } from "../ui/field";
import { Picture } from "../ui/image";
import { useEditor } from "./editor";

type ImageFieldProps = { label: string; hint?: string; required?: boolean; value: string | null; error?: string; onChange: (id: string | null) => void };

/** Chooses one picture: from the library, by searching it, or by adding a new one without leaving the page. */
export function ImageField({ label, hint, required, value, error, onChange }: ImageFieldProps) {
  const { images, addImages, mayUpload } = useEditor();
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [found, setFound] = useState<string[] | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [alt, setAlt] = useState("");
  const [working, setWorking] = useState(false);
  const [message, setMessage] = useState("");
  const listId = useId();
  const chosen = images.find(({ id }) => id === value);
  const shown = found ? images.filter(({ id }) => found.includes(id)) : images;

  const choose = (id: string | null) => {
    onChange(id);
    setOpen(false);
    setMessage("");
  };
  const work = async (task: () => Promise<void>) => {
    setWorking(true);
    setMessage("");
    await task().catch(() => setMessage("This did not work. Check your connection and try again."));
    setWorking(false);
  };
  const find = () => work(async () => {
    if (!search.trim()) return setFound(null);
    const results = await findImages(search);
    addImages(results);
    setFound(results.map(({ id }) => id));
    if (!results.length) setMessage("No image has this in its description or file name.");
  });
  const upload = () => work(async () => {
    if (!file || !alt.trim()) return setMessage("Choose a file and describe the image.");
    if (file.size > 5 * 1024 * 1024) return setMessage("Use a file of 5 MB or less.");
    const form = new FormData();
    form.set("file", file);
    form.set("alt", alt);
    const result = await addImage(form);
    if (!result.image) return setMessage(Object.values(result.fields ?? {})[0] ?? result.message ?? "The image could not be added.");
    addImages([result.image]);
    setFile(null);
    setAlt("");
    choose(result.image.id);
  });
  // Enter would send the whole form.
  const onEnter = (action: () => void) => (event: KeyboardEvent) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    action();
  };
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-1.5 font-semibold">{label}{!required && <span className="font-normal text-muted"> (optional)</span>}</legend>
      <div className="flex flex-wrap items-center gap-3">
        {chosen && <><Picture image={chosen} className="size-20" /><p className="min-w-0 flex-1 basis-40 text-sm text-muted">{chosen.alt}</p></>}
        <Button variant="secondary" aria-expanded={open} aria-controls={listId} onClick={() => setOpen(!open)}>{chosen ? "Change image" : "Choose an image"}</Button>
        {chosen && !required && <Button variant="secondary" onClick={() => choose(null)}>Remove image</Button>}
      </div>
      {(error || hint) && <p className={`text-sm ${error ? "text-danger" : "text-muted"}`}>{error ?? hint}</p>}
      <div id={listId} hidden={!open} className="space-y-4 rounded-xl border border-line bg-raised p-4">
        {open && (
          <>
            <div className="flex flex-wrap items-end gap-3">
              <div className="flex-1 basis-48"><Field label="Search the library" type="search" value={search} onChange={(event) => setSearch(event.target.value)} onKeyDown={onEnter(find)} /></div>
              <Button variant="secondary" loading={working} onClick={find}>Search</Button>
            </div>
            <div className="flex max-h-72 flex-wrap gap-2 overflow-y-auto">
              {shown.map((image) => (
                <button key={image.id} type="button" aria-pressed={image.id === value} onClick={() => choose(image.id)} className={`rounded-xl border-2 p-1 ${image.id === value ? "border-accent" : "border-transparent hover:border-control"}`}>
                  <Picture image={image} className="size-20" />
                </button>
              ))}
              {images.length === 0 && <p className="text-muted">There are no images yet.</p>}
            </div>
            {mayUpload && (
              <div className="space-y-3 border-t border-line pt-4">
                <Field label="Or add a new image" type="file" accept="image/jpeg,image/png,image/webp" hint="JPEG, PNG or WebP, up to 5 MB" onChange={(event) => setFile(event.target.files?.[0] ?? null)} />
                {file && <Field label="Describe the image" required={false} maxLength={300} hint="For people who cannot see it, and for search engines" value={alt} onChange={(event) => setAlt(event.target.value)} onKeyDown={onEnter(upload)} />}
                {file && <Button variant="secondary" loading={working} onClick={upload}>Upload and use</Button>}
              </div>
            )}
          </>
        )}
        <p role="status" className="text-sm font-semibold empty:hidden">{message}</p>
      </div>
    </fieldset>
  );
}

/** The same, as a field of the form around it. */
export function FormImage({ name, defaultValue, ...props }: Omit<ImageFieldProps, "value" | "onChange" | "error"> & { name: string; defaultValue: string | null }) {
  const { fields } = useFormResult();
  const [value, setValue] = useState(defaultValue);
  return <><ImageField {...props} value={value} onChange={setValue} error={fields?.[name]} /><input type="hidden" name={name} value={value ?? ""} /></>;
}
