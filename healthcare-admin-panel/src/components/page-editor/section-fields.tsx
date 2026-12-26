"use client";

import { ArrowDown, ArrowUp, Bold, Link2, Plus, Trash2 } from "lucide-react";
import { useRef, type ReactNode } from "react";
import { EMPTY_CARD, EMPTY_POINT, EMPTY_QUESTION, type Block, type SectionOf } from "@/lib/sections";
import { Field } from "../ui/field";
import { SelectField, TextAreaField } from "../ui/more-fields";
import { ImageField } from "./image-field";

export type Option = { value: string; label: string };
export type Choices = { products: Option[]; categories: Option[] };
type FieldsProps = Choices & { block: Block; errorAt: (field: string) => string | undefined; change: (part: object) => void };

const FORMATTING = "Write **two stars** around bold words, and links as [words](/page).";
const small = "inline-flex min-h-11 min-w-11 items-center justify-center gap-2 rounded-xl border border-control bg-surface px-3 font-semibold hover:bg-raised disabled:opacity-40";
const orNull = (value: string) => value || null;

type AreaProps = { label: string; value: string; rows: number; optional?: boolean; error?: string; hint?: string; onChange: (value: string) => void };

/** A text box with buttons that write the marks for bold words and links. */
function FormattedArea({ label, value, rows, optional, error, hint, onChange }: AreaProps) {
  const box = useRef<HTMLTextAreaElement>(null);
  const wrap = (before: string, after: string, words: string, select: [number, number]) => {
    const { selectionStart: start, selectionEnd: end } = box.current!;
    const inside = value.slice(start, end) || words;
    onChange(value.slice(0, start) + before + inside + after + value.slice(end));
    // The box shows the new text only after React has drawn it.
    requestAnimationFrame(() => {
      const from = start + before.length + (select[0] ? inside.length + select[0] : 0);
      box.current?.focus();
      box.current?.setSelectionRange(from, from + (select[0] ? select[1] : inside.length));
    });
  };
  return (
    <div className="space-y-2">
      <TextAreaField ref={box} label={label} required={!optional} rows={rows} error={error} hint={hint ? `${hint} ${FORMATTING}` : FORMATTING} value={value} onChange={(event) => onChange(event.target.value)} />
      <div className="flex gap-2">
        <button type="button" className={small} aria-label={`Bold, ${label}`} onClick={() => wrap("**", "**", "bold words", [0, 0])}><Bold aria-hidden className="size-4" />Bold</button>
        <button type="button" className={small} aria-label={`Link, ${label}`} onClick={() => wrap("[", "](/page)", "words", [2, 5])}><Link2 aria-hidden className="size-4" />Link</button>
      </div>
    </div>
  );
}

type RowsProps<T> = { noun: string; items: T[]; empty: T; most: number; error?: string; onChange: (items: T[]) => void; children: (item: T, index: number, set: (part: Partial<T>) => void) => ReactNode };

/** Small forms inside a section, such as cards or steps. */
function Rows<T extends object>({ noun, items, empty, most, error, onChange, children }: RowsProps<T>) {
  const swap = (a: number, b: number) => onChange(items.map((item, index) => (index === a ? items[b]! : index === b ? items[a]! : item)));
  return (
    <div className="space-y-3">
      {items.map((item, index) => (
        <div key={index} role="group" aria-label={`${noun} ${index + 1}`} className="space-y-4 rounded-xl border border-line bg-raised p-4">
          <div className="flex items-center justify-between gap-2">
            <p className="font-semibold">{noun} {index + 1}</p>
            <div className="flex gap-2">
              <button type="button" className={small} disabled={index === 0} onClick={() => swap(index, index - 1)} aria-label={`Move ${noun.toLowerCase()} ${index + 1} up`}><ArrowUp aria-hidden className="size-4" /></button>
              <button type="button" className={small} disabled={index === items.length - 1} onClick={() => swap(index, index + 1)} aria-label={`Move ${noun.toLowerCase()} ${index + 1} down`}><ArrowDown aria-hidden className="size-4" /></button>
              <button type="button" className={small} disabled={items.length === 1} onClick={() => onChange(items.filter((_, at) => at !== index))} aria-label={`Remove ${noun.toLowerCase()} ${index + 1}`}><Trash2 aria-hidden className="size-4" /></button>
            </div>
          </div>
          {children(item, index, (part) => onChange(items.map((row, at) => (at === index ? { ...row, ...part } : row))))}
        </div>
      ))}
      {error && <p className="text-sm text-danger">{error}</p>}
      <button type="button" className={small} disabled={items.length >= most} onClick={() => onChange([...items, empty])}><Plus aria-hidden className="size-4" />Add {noun.toLowerCase()}</button>
    </div>
  );
}

const cell = "min-h-11 w-full min-w-32 rounded-lg border border-control bg-surface px-2";

function TableFields({ block: { columns, rows, highlight }, change, errorAt }: { block: SectionOf<"table"> } & Pick<FieldsProps, "change" | "errorAt">) {
  const without = <T,>(all: T[], index: number) => all.filter((_, at) => at !== index);
  const removeColumn = (index: number) =>
    change({ columns: without(columns, index), rows: rows.map((row) => without(row, index)), highlight: highlight === null || highlight === index ? null : highlight > index ? highlight - 1 : highlight });
  const error = errorAt("columns") ?? errorAt("rows");
  return (
    <fieldset className="min-w-0 space-y-3">
      <legend className="mb-1.5 font-semibold">Table</legend>
      <div className="overflow-x-auto rounded-xl border border-line bg-raised p-3">
        <table className="w-full border-separate border-spacing-1">
          <thead>
            <tr>
              {columns.map((name, index) => <th key={index} scope="col"><input className={`${cell} font-semibold`} aria-label={`Title of column ${index + 1}`} placeholder={`Column ${index + 1}`} maxLength={80} value={name} onChange={(event) => change({ columns: columns.map((old, at) => (at === index ? event.target.value : old)) })} /></th>)}
              <td />
            </tr>
          </thead>
          <tbody>
            {rows.map((row, place) => (
              <tr key={place}>
                {row.map((value, index) => (
                  <td key={index}><input className={cell} aria-label={`Row ${place + 1}, column ${index + 1}`} maxLength={300} value={value} onChange={(event) => change({ rows: rows.map((old, at) => (at === place ? old.map((text, column) => (column === index ? event.target.value : text)) : old)) })} /></td>
                ))}
                <td><button type="button" className={small} disabled={rows.length === 1} aria-label={`Remove row ${place + 1}`} onClick={() => change({ rows: without(rows, place) })}><Trash2 aria-hidden className="size-4" /></button></td>
              </tr>
            ))}
            <tr>{columns.map((_, index) => <td key={index}><button type="button" className={small} disabled={columns.length <= 2} aria-label={`Remove column ${index + 1}`} onClick={() => removeColumn(index)}><Trash2 aria-hidden className="size-4" /></button></td>)}</tr>
          </tbody>
        </table>
      </div>
      {error && <p className="text-sm text-danger">{error}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className={small} disabled={rows.length >= 60} onClick={() => change({ rows: [...rows, columns.map(() => "")] })}><Plus aria-hidden className="size-4" />Add row</button>
        <button type="button" className={small} disabled={columns.length >= 6} onClick={() => change({ columns: [...columns, ""], rows: rows.map((row) => [...row, ""]) })}><Plus aria-hidden className="size-4" />Add column</button>
      </div>
      <SelectField label="Column to point out" required value={highlight ?? ""} onChange={(event) => change({ highlight: event.target.value === "" ? null : Number(event.target.value) })} options={[{ value: "", label: "None" }, ...columns.map((name, index) => ({ value: String(index), label: name || `Column ${index + 1}` }))]} />
    </fieldset>
  );
}

export function SectionFields({ block, change, errorAt, products, categories }: FieldsProps) {
  type TextOptions = { area?: number; optional?: boolean; hint?: string; formatted?: boolean };
  /** One text box, of the section itself or of a row inside it. */
  const input = (path: string, label: string, value: string | null | undefined, update: (value: string | null) => void, { area, optional, hint, formatted }: TextOptions = {}) => {
    const set = (next: string) => update(optional ? orNull(next) : next);
    if (formatted) return <FormattedArea label={label} value={value ?? ""} rows={area ?? 4} optional={optional} error={errorAt(path)} hint={hint} onChange={set} />;
    const common = { label, hint, required: !optional, error: errorAt(path), value: value ?? "" };
    return area ? <TextAreaField {...common} rows={area} onChange={(event) => set(event.target.value)} /> : <Field {...common} onChange={(event) => set(event.target.value)} />;
  };
  const text = (field: string, label: string, value: string | null | undefined, options?: TextOptions) => input(field, label, value, (next) => change({ [field]: next }), options);
  const title = (value: string | null, hint?: string) => text("title", "Title", value, { optional: true, hint });
  const image = (required: boolean, value: string | null | undefined, hint?: string) => (
    <ImageField label="Image" required={required} hint={hint} value={value || null} error={errorAt("imageId")} onChange={(id) => change({ imageId: required ? (id ?? "") : id })} />
  );
  const pick = (field: string, label: string, value: string | number, options: [value: string, label: string][]) => (
    <SelectField label={label} required value={String(value)} error={errorAt(field)} onChange={(event) => change({ [field]: typeof value === "number" ? Number(event.target.value) : event.target.value })} options={options.map(([key, name]) => ({ value: key, label: name }))} />
  );
  const several = (field: "productIds" | "categoryIds", label: string, chosen: string[], options: Option[]) => (
    <SelectField
      label={label} required multiple size={6} value={chosen} error={errorAt(field)} options={options} hint="Hold Ctrl to choose more than one"
      onChange={(event) => change({ [field]: [...event.target.selectedOptions].map(({ value }) => value) })}
    />
  );
  const pair = (children: ReactNode) => <div className="grid gap-4 sm:grid-cols-2">{children}</div>;
  const button = (value: { linkLabel: string | null; href: string | null }) =>
    pair(<>{text("linkLabel", "Button text", value.linkLabel, { optional: true })}{text("href", "Button link", value.href, { optional: true, hint: "Such as /products" })}</>);
  const onePerLine = (field: string, label: string, items: string[], rows = 5) => (
    <FormattedArea label={label} rows={rows} error={errorAt(field)} hint="One on each line." value={items.join("\n")} onChange={(value) => change({ [field]: value.split("\n") })} />
  );

  switch (block.type) {
    case "heading":
      return <>{text("text", "Heading", block.text)}{text("accent", "Last words in colour", block.accent, { optional: true })}{pick("level", "Size", block.level, [["2", "Large"], ["3", "Small"]])}</>;
    case "text":
      return text("text", "Text", block.text, { area: 8, formatted: true, hint: "An empty line starts a new paragraph." });
    case "list":
      return (
        <>
          {onePerLine("items", "One item on each line", block.items)}
          <SelectField label="Style" required value={block.numbered ? "yes" : "no"} onChange={(event) => change({ numbered: event.target.value === "yes" })} options={[{ value: "no", label: "Points" }, { value: "yes", label: "Numbers" }]} />
        </>
      );
    case "image":
      return <>{image(true, block.imageId)}{pair(<>{text("caption", "Caption", block.caption, { optional: true })}{pick("size", "Width", block.size ?? "MEDIUM", [["SMALL", "Small"], ["MEDIUM", "As wide as the text"], ["FULL", "Full width"]])}</>)}</>;
    case "quote":
      return <>{text("text", "Quote", block.text, { area: 3 })}{text("by", "Who said it", block.by, { optional: true })}</>;
    case "callout":
      return (
        <>
          {pick("tone", "Kind", block.tone ?? "NEUTRAL", [["NEUTRAL", "Plain box"], ["INFO", "Information"], ["SUCCESS", "Good to know"], ["WARNING", "Please note"], ["DANGER", "Warning"]])}
          {title(block.title)}{text("text", "Text", block.text, { area: 3, formatted: true })}{button(block)}
        </>
      );
    case "contents":
      return <>{title(block.title)}<p className="text-muted">Lists every heading and titled section of this page. It changes by itself.</p></>;
    case "split":
      return <>{title(block.title)}{text("text", "Text", block.text, { area: 5, formatted: true })}{image(true, block.imageId, "On a phone it comes below the text.")}{pick("side", "Image on the", block.side, [["RIGHT", "Right"], ["LEFT", "Left"]])}{button(block)}</>;
    case "hero":
      return <>{text("title", "Title", block.title)}{text("text", "Text", block.text, { area: 2, optional: true })}{button(block)}{image(false, block.imageId)}</>;
    case "cards":
      return (
        <>
          {title(block.title)}{pick("columns", "Cards in a row", block.columns, [["1", "One"], ["2", "Two"], ["3", "Three"]])}
          <Rows noun="Card" items={block.items} empty={EMPTY_CARD} most={24} error={errorAt("items.")} onChange={(items) => change({ items })}>
            {(card, index, set) => (
              <>
                {pair(<>{input(`items.${index}.title`, "Card title", card.title, (value) => set({ title: value ?? "" }))}{input(`items.${index}.tag`, "Small label", card.tag, (tag) => set({ tag }), { optional: true })}</>)}
                {input(`items.${index}.text`, "Card text", card.text, (value) => set({ text: value }), { area: 3, optional: true, formatted: true })}
                <ImageField label="Card image" value={card.imageId} error={errorAt(`items.${index}.imageId`)} onChange={(imageId) => set({ imageId })} />
                {pair(<>{input(`items.${index}.linkLabel`, "Button text", card.linkLabel, (linkLabel) => set({ linkLabel }), { optional: true })}{input(`items.${index}.href`, "Button link", card.href, (href) => set({ href }), { optional: true, hint: "Such as /products" })}</>)}
              </>
            )}
          </Rows>
        </>
      );
    case "points":
      return (
        <>
          {title(block.title)}
          {pair(<>{pick("marker", "In front of each point", block.marker, [["CHECK", "Tick"], ["NUMBER", "Number, for steps"], ["DOT", "Dot"]])}{pick("columns", "Columns", block.columns, [["1", "One"], ["2", "Two"]])}</>)}
          <Rows noun="Point" items={block.items} empty={EMPTY_POINT} most={30} error={errorAt("items.")} onChange={(items) => change({ items })}>
            {(point, index, set) => <>{input(`items.${index}.title`, "Point title", point.title, (value) => set({ title: value ?? "" }))}{input(`items.${index}.text`, "Point text", point.text, (value) => set({ text: value }), { area: 2, optional: true, formatted: true })}</>}
          </Rows>
        </>
      );
    case "table":
      return <>{title(block.title)}<TableFields block={block} change={change} errorAt={errorAt} />{text("note", "Note below the table", block.note, { optional: true })}</>;
    case "prosCons":
      return <>{title(block.title)}{onePerLine("pros", "Pros", block.pros, 4)}{onePerLine("cons", "Cons", block.cons, 4)}</>;
    case "questions":
      return (
        <>
          {title(block.title)}
          <Rows noun="Question" items={block.items} empty={EMPTY_QUESTION} most={30} error={errorAt("items.")} onChange={(items) => change({ items })}>
            {(row, index, set) => <>{input(`items.${index}.question`, "Question", row.question, (value) => set({ question: value ?? "" }))}{input(`items.${index}.answer`, "Answer", row.answer, (value) => set({ answer: value ?? "" }), { area: 3, formatted: true })}</>}
          </Rows>
        </>
      );
    case "action":
      return (
        <>
          {text("title", "Title", block.title)}{text("text", "Text", block.text, { area: 2, optional: true })}
          {pair(<>{text("linkLabel", "Button text", block.linkLabel)}{text("href", "Button link", block.href, { hint: "Such as /products" })}</>)}
          {pair(<>{text("secondLabel", "Second button text", block.secondLabel, { optional: true })}{text("secondHref", "Second button link", block.secondHref, { optional: true })}</>)}
        </>
      );
    case "author":
      return <>{pair(<>{text("name", "Name", block.name)}{text("role", "Job or qualification", block.role, { optional: true })}</>)}{text("text", "About the author", block.text, { area: 3, optional: true, formatted: true })}{image(false, block.imageId)}</>;
    case "share":
      return title(block.title);
    case "products":
      return <>{title(block.title)}{several("productIds", "Products", block.productIds, products)}</>;
    case "categories":
      return <>{title(block.title)}{several("categoryIds", "Categories", block.categoryIds, categories)}</>;
    case "banners":
      return <p className="text-muted">Shows the banners that are live, from Menus and banners.</p>;
    case "articles":
      return <>{title(block.title)}<Field label="How many" required type="number" min={1} max={12} error={errorAt("count")} value={block.count} onChange={(event) => change({ count: Number(event.target.value) })} /></>;
    case "faqs":
      return <>{title(block.title)}{text("topic", "Only this topic", block.topic, { optional: true })}</>;
    case "newsletter":
      return <>{title(block.title)}{text("text", "Text", block.text, { optional: true })}</>;
    case "enquiry":
      return <>{title(block.title)}{text("text", "Text", block.text, { optional: true })}{pick("kind", "Used for", block.kind, [["CONTACT", "Questions"], ["FEEDBACK", "Feedback"]])}{image(false, block.imageId, "Shown behind the form.")}</>;
  }
}

const PLAIN = { background: "NONE", align: "LEFT", space: "NORMAL" } as const;

export function LookFields({ look = PLAIN, change }: { look?: Block["look"]; change: FieldsProps["change"] }) {
  const pick = (field: keyof typeof PLAIN, label: string, options: Option[]) => <SelectField label={label} required value={look[field]} onChange={(event) => change({ look: { ...look, [field]: event.target.value } })} options={options} />;
  return (
    <details className="rounded-xl border border-line px-4 py-1 open:pb-4">
      <summary className="min-h-11 cursor-pointer content-center font-semibold">Look: background, alignment and space</summary>
      <div className="grid gap-4 pt-2 sm:grid-cols-3">
        {pick("background", "Background", [{ value: "NONE", label: "None" }, { value: "GRAY", label: "Grey" }, { value: "TINT", label: "Light green" }, { value: "OUTLINE", label: "Border" }])}
        {pick("align", "Alignment", [{ value: "LEFT", label: "Left" }, { value: "CENTER", label: "Centre" }])}
        {pick("space", "Space above", [{ value: "NORMAL", label: "Normal" }, { value: "COMPACT", label: "Small" }, { value: "LARGE", label: "Large" }])}
      </div>
    </details>
  );
}
