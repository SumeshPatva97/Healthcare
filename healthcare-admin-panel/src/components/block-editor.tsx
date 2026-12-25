"use client";

import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { useState } from "react";
import type { components } from "@/lib/api/schema";
import { useFormResult } from "./ui/action-form";
import { SelectField, TextAreaField } from "./ui/more-fields";
import { Field } from "./ui/field";
import type { PickerImage } from "./ui/image-picker";

type Block = components["schemas"]["ContentBlockInput"];
type Type = Block["type"];
type Option = { value: string; label: string };
type BlockEditorProps = { blocks: Block[]; images: PickerImage[]; products: Option[]; categories: Option[] };

const NAMES: Record<Type, string> = {
  heading: "Heading", text: "Text", list: "List", image: "Image", quote: "Quote", callout: "Highlighted box", hero: "Large opening section", products: "Chosen products",
  categories: "Chosen categories", banners: "Banners", articles: "Latest articles", faqs: "Questions and answers", newsletter: "Newsletter sign-up", enquiry: "Contact form",
};
const EMPTY: { [K in Type]: Extract<Block, { type: K }> } = {
  heading: { type: "heading", text: "", level: 2 },
  text: { type: "text", text: "" },
  list: { type: "list", items: [], numbered: false },
  image: { type: "image", imageId: "", caption: null },
  quote: { type: "quote", text: "", by: null },
  callout: { type: "callout", title: null, text: "", linkLabel: null, href: null },
  hero: { type: "hero", title: "", text: null, linkLabel: null, href: null, imageId: null },
  products: { type: "products", title: null, productIds: [] },
  categories: { type: "categories", title: null, categoryIds: [] },
  banners: { type: "banners" },
  articles: { type: "articles", title: null, count: 3 },
  faqs: { type: "faqs", title: null, topic: null },
  newsletter: { type: "newsletter", title: null, text: null },
  enquiry: { type: "enquiry", title: null, text: null, kind: "CONTACT" },
};
const FORMATTING = "Write **two stars** around bold words, and links as [words](/page).";
const iconButton = "inline-flex size-11 items-center justify-center rounded-xl border border-control bg-surface hover:bg-raised disabled:opacity-40";

type FieldsProps = Omit<BlockEditorProps, "blocks"> & { block: Block; errorAt: (field: string) => string | undefined; change: (part: object) => void };

function BlockFields({ block, change, errorAt, images, products, categories }: FieldsProps) {
  const orNull = (value: string) => value || null;
  const text = (field: string, label: string, value: string | null, options: { area?: number; optional?: boolean; hint?: string } = {}) => {
    const shared = { label, hint: options.hint, required: !options.optional, error: errorAt(field), value: value ?? "" };
    const update = (next: string) => change({ [field]: options.optional ? orNull(next) : next });
    return options.area ? <TextAreaField {...shared} rows={options.area} onChange={(event) => update(event.target.value)} /> : <Field {...shared} onChange={(event) => update(event.target.value)} />;
  };
  const image = (required: boolean, value: string | null) => (
    <SelectField
      label="Image" required={required} value={value ?? ""} error={errorAt("imageId")} onChange={(event) => change({ imageId: required ? event.target.value : orNull(event.target.value) })}
      options={[{ value: "", label: required ? "Choose an image" : "No image" }, ...images.map(({ id, alt }) => ({ value: id, label: alt }))]}
    />
  );
  const several = (field: "productIds" | "categoryIds", label: string, chosen: string[], options: Option[]) => (
    <SelectField
      label={label} required multiple size={6} value={chosen} error={errorAt(field)} options={options} hint="Hold Ctrl to choose more than one"
      onChange={(event) => change({ [field]: [...event.target.selectedOptions].map(({ value }) => value) })}
    />
  );
  const button = (value: { linkLabel: string | null; href: string | null }) => (
    <div className="grid gap-4 sm:grid-cols-2">
      {text("linkLabel", "Button text", value.linkLabel, { optional: true })}
      {text("href", "Button link", value.href, { optional: true, hint: "Such as /products" })}
    </div>
  );
  switch (block.type) {
    case "heading":
      return <>{text("text", "Heading", block.text)}<SelectField label="Size" required value={String(block.level)} onChange={(event) => change({ level: Number(event.target.value) })} options={[{ value: "2", label: "Large" }, { value: "3", label: "Small" }]} /></>;
    case "text":
      return text("text", "Text", block.text, { area: 6, hint: FORMATTING });
    case "list":
      return (
        <>
          <TextAreaField label="One item on each line" required rows={5} hint={FORMATTING} error={errorAt("items")} value={block.items.join("\n")} onChange={(event) => change({ items: event.target.value.split("\n") })} />
          <SelectField label="Style" required value={block.numbered ? "yes" : "no"} onChange={(event) => change({ numbered: event.target.value === "yes" })} options={[{ value: "no", label: "Points" }, { value: "yes", label: "Numbers" }]} />
        </>
      );
    case "image":
      return <>{image(true, block.imageId)}{text("caption", "Caption", block.caption, { optional: true })}</>;
    case "quote":
      return <>{text("text", "Quote", block.text, { area: 3 })}{text("by", "Who said it", block.by, { optional: true })}</>;
    case "callout":
      return <>{text("title", "Title", block.title, { optional: true })}{text("text", "Text", block.text, { area: 3, hint: FORMATTING })}{button(block)}</>;
    case "hero":
      return <>{text("title", "Title", block.title)}{text("text", "Text", block.text, { area: 2, optional: true })}{button(block)}{image(false, block.imageId)}</>;
    case "products":
      return <>{text("title", "Title", block.title, { optional: true })}{several("productIds", "Products", block.productIds, products)}</>;
    case "categories":
      return <>{text("title", "Title", block.title, { optional: true })}{several("categoryIds", "Categories", block.categoryIds, categories)}</>;
    case "banners":
      return <p className="text-muted">Shows the banners that are live, from Menus and banners.</p>;
    case "articles":
      return <>{text("title", "Title", block.title, { optional: true })}<Field label="How many" required type="number" min={1} max={12} error={errorAt("count")} value={block.count} onChange={(event) => change({ count: Number(event.target.value) })} /></>;
    case "faqs":
      return <>{text("title", "Title", block.title, { optional: true })}{text("topic", "Only this topic", block.topic, { optional: true })}</>;
    case "newsletter":
      return <>{text("title", "Title", block.title, { optional: true })}{text("text", "Text", block.text, { optional: true })}</>;
    case "enquiry":
      return (
        <>
          {text("title", "Title", block.title, { optional: true })}
          {text("text", "Text", block.text, { optional: true })}
          <SelectField label="Used for" required value={block.kind} onChange={(event) => change({ kind: event.target.value })} options={[{ value: "CONTACT", label: "Questions" }, { value: "FEEDBACK", label: "Feedback" }]} />
        </>
      );
  }
}

/** Builds a page from safe sections. The API checks them again, and there is no section that accepts HTML. */
export function BlockEditor({ blocks, ...choices }: BlockEditorProps) {
  const [items, setItems] = useState(() => blocks.map((block, id) => ({ id, block })));
  const [nextId, setNextId] = useState(blocks.length);
  const [type, setType] = useState<Type>("text");
  const { fields = {} } = useFormResult();

  const swap = (a: number, b: number) => setItems((all) => all.map((item, index) => (index === a ? all[b]! : index === b ? all[a]! : item)));
  const add = () => {
    setItems((all) => [...all, { id: nextId, block: { ...EMPTY[type] } }]);
    setNextId((id) => id + 1);
  };
  const clean = (block: Block): Block => (block.type === "list" ? { ...block, items: block.items.map((item) => item.trim()).filter(Boolean) } : block);
  return (
    <fieldset className="space-y-4">
      <legend className="mb-1.5 text-lg font-bold">Page content</legend>
      {items.length === 0 && <p className="text-muted">This page is empty. Add the first section below.</p>}
      {items.map(({ id, block }, index) => {
        const name = `Section ${index + 1}: ${NAMES[block.type]}`;
        const errorAt = (field: string) => Object.entries(fields).find(([path]) => path === `blocks.${index}.${field}` || path.startsWith(`blocks.${index}.${field}.`))?.[1];
        return (
          <section key={id} aria-label={name} className="space-y-4 rounded-xl border border-line p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-bold">{name}</h3>
              <div className="flex gap-2">
                <button type="button" className={iconButton} disabled={index === 0} onClick={() => swap(index, index - 1)} aria-label={`Move section ${index + 1} up`}><ArrowUp aria-hidden className="size-5" /></button>
                <button type="button" className={iconButton} disabled={index === items.length - 1} onClick={() => swap(index, index + 1)} aria-label={`Move section ${index + 1} down`}><ArrowDown aria-hidden className="size-5" /></button>
                <button type="button" className={iconButton} onClick={() => setItems((all) => all.filter((item) => item.id !== id))} aria-label={`Remove section ${index + 1}`}><Trash2 aria-hidden className="size-5" /></button>
              </div>
            </div>
            {fields[`blocks.${index}`] && <p className="text-danger">{fields[`blocks.${index}`]}</p>}
            <BlockFields block={block} errorAt={errorAt} {...choices} change={(part) => setItems((all) => all.map((item) => (item.id === id ? { id, block: { ...item.block, ...part } as Block } : item)))} />
          </section>
        );
      })}
      <div className="flex flex-wrap items-end gap-3">
        <SelectField label="New section" required value={type} onChange={(event) => setType(event.target.value as Type)} options={Object.entries(NAMES).map(([value, label]) => ({ value, label }))} />
        <button type="button" onClick={add} className="min-h-11 rounded-xl border border-control bg-surface px-5 font-semibold hover:bg-raised">Add section</button>
      </div>
      <input type="hidden" name="blocks" value={JSON.stringify(items.map(({ block }) => clean(block)))} />
    </fieldset>
  );
}
