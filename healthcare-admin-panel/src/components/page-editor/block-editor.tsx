"use client";

import { ArrowDown, ArrowUp, ChevronDown, Copy, GripVertical, Plus, Trash2 } from "lucide-react";
import { useRef, useState } from "react";
import { cleaned, EMPTY, SECTION_GROUPS, SECTION_NAMES, summaryOf, type Block, type SectionType } from "@/lib/sections";
import { useFormResult } from "../ui/action-form";
import { LookFields, SectionFields, type Choices } from "./section-fields";

const MOST = 100;
const iconButton = "inline-flex size-11 items-center justify-center rounded-xl border border-control bg-surface hover:bg-raised disabled:opacity-40";
const wideButton = "inline-flex min-h-11 items-center gap-2 rounded-xl border border-control bg-surface px-4 font-semibold hover:bg-raised disabled:opacity-40";
type Item = { id: number; block: Block };

/** Every kind of section, with a few words about each. */
function SectionPicker({ onPick, onClose }: { onPick: (type: SectionType) => void; onClose: () => void }) {
  return (
    <section
      aria-label="Choose a section" className="space-y-5 rounded-xl border border-accent bg-raised p-4"
      onKeyDown={(event) => event.key === "Escape" && onClose()}
    >
      <div className="flex items-center justify-between gap-3"><h3 className="text-lg font-bold">Choose a section</h3><button type="button" className={wideButton} onClick={onClose}>Close</button></div>
      {SECTION_GROUPS.map(({ title, kinds }, group) => (
        <div key={title} className="space-y-2">
          <h4 className="font-semibold text-muted">{title}</h4>
          <ul className="grid gap-2 sm:grid-cols-2">
            {Object.entries(kinds).map(([type, { name, about }], index) => (
              <li key={type}>
                {/* The keyboard starts here, because the person has just asked for this list. */}
                <button type="button" autoFocus={group + index === 0} onClick={() => onPick(type as SectionType)} className="h-full w-full rounded-xl border border-line bg-surface p-3 text-left hover:border-control">
                  <span className="block font-semibold">{name}</span><span className="block text-sm text-muted">{about}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      ))}
    </section>
  );
}

/** Builds a page from safe sections. The API checks them again, and there is no section that accepts HTML. */
export function BlockEditor({ blocks, ...choices }: Choices & { blocks: Block[] }) {
  const [items, setItems] = useState<Item[]>(() => blocks.map((block, id) => ({ id, block })));
  const [nextId, setNextId] = useState(blocks.length);
  const [closed, setClosed] = useState<ReadonlySet<number>>(new Set());
  /** The place where a new section goes, while someone is choosing its kind. */
  const [adding, setAdding] = useState<number | null>(null);
  const [dragged, setDragged] = useState<number | null>(null);
  const { fields = {} } = useFormResult();
  const list = useRef<HTMLDivElement>(null);
  const full = items.length >= MOST;

  const move = (from: number, to: number) =>
    setItems((all) => {
      const rest = all.filter((_, index) => index !== from);
      return [...rest.slice(0, to), all[from]!, ...rest.slice(to)];
    });
  const insert = (at: number, block: Block) => {
    setItems((all) => [...all.slice(0, at), { id: nextId, block }, ...all.slice(at)]);
    setNextId((id) => id + 1);
    setAdding(null);
    requestAnimationFrame(() => list.current?.querySelector<HTMLElement>(`[data-section="${nextId}"] :is(input, textarea, select)`)?.focus());
  };
  const toggle = (id: number) => setClosed((all) => new Set(all.has(id) ? [...all].filter((item) => item !== id) : [...all, id]));
  const picker = (at: number) => adding === at && <SectionPicker onPick={(type) => insert(at, structuredClone(EMPTY[type]) as Block)} onClose={() => setAdding(null)} />;

  return (
    <fieldset className="min-w-0 space-y-4">
      <legend className="mb-1.5 text-lg font-bold">Sections</legend>
      {items.length > 1 && (
        <div className="flex flex-wrap gap-2">
          <button type="button" className={wideButton} onClick={() => setClosed(new Set(items.map(({ id }) => id)))}>Close all</button>
          <button type="button" className={wideButton} onClick={() => setClosed(new Set())}>Open all</button>
        </div>
      )}
      {items.length === 0 && <p className="text-muted">This page is empty. Add the first section below.</p>}
      <div ref={list} className="space-y-4">
        {items.map(({ id, block }, index) => {
          const place = index + 1;
          const name = `Section ${place}: ${SECTION_NAMES[block.type]}`;
          const mine = Object.entries(fields).filter(([path]) => path === `blocks.${index}` || path.startsWith(`blocks.${index}.`));
          // A path that ends with a dot asks only for the list itself, not for what is inside it.
          const errorAt = (field: string) => mine.find(([path]) => (field.endsWith(".") ? path === `blocks.${index}.${field.slice(0, -1)}` : path === `blocks.${index}.${field}` || path.startsWith(`blocks.${index}.${field}.`)))?.[1];
          // An error may never hide in a closed section.
          const open = !closed.has(id) || mine.length > 0;
          return (
            <div key={id} className="space-y-4">
              <section
                aria-label={name} data-section={id}
                className={`space-y-4 rounded-xl border p-4 ${dragged === index ? "border-accent opacity-60" : "border-line"}`}
                onDragOver={(event) => dragged !== null && event.preventDefault()}
                onDrop={(event) => {
                  if (dragged === null) return;
                  event.preventDefault();
                  move(dragged, index);
                  setDragged(null);
                }}
              >
                <div className="flex flex-wrap items-center gap-2">
                  {/* For the mouse. The arrows beside it do the same for everyone. */}
                  <span aria-hidden draggable title="Drag to another place" className="cursor-grab p-1 text-muted" onDragStart={(event) => { event.dataTransfer.setData("text/plain", name); setDragged(index); }} onDragEnd={() => setDragged(null)}><GripVertical className="size-5" /></span>
                  <h3 className="min-w-0 flex-1 basis-40">
                    <button type="button" aria-expanded={open} onClick={() => toggle(id)} className="flex min-h-11 w-full items-center gap-2 text-left font-bold">
                      <ChevronDown aria-hidden className={`size-5 shrink-0 ${open ? "" : "-rotate-90"}`} />
                      <span className="min-w-0">{name}{!open && <span className="block truncate text-sm font-normal text-muted">{summaryOf(block)}</span>}</span>
                    </button>
                  </h3>
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className={iconButton} disabled={index === 0} onClick={() => move(index, index - 1)} aria-label={`Move section ${place} up`}><ArrowUp aria-hidden className="size-5" /></button>
                    <button type="button" className={iconButton} disabled={place === items.length} onClick={() => move(index, place)} aria-label={`Move section ${place} down`}><ArrowDown aria-hidden className="size-5" /></button>
                    <button type="button" className={iconButton} disabled={full} onClick={() => insert(place, structuredClone(block))} aria-label={`Copy section ${place}`}><Copy aria-hidden className="size-5" /></button>
                    <button type="button" className={iconButton} disabled={full} onClick={() => setAdding(place)} aria-label={`Add a section below section ${place}`}><Plus aria-hidden className="size-5" /></button>
                    <button type="button" className={iconButton} onClick={() => setItems((all) => all.filter((item) => item.id !== id))} aria-label={`Remove section ${place}`}><Trash2 aria-hidden className="size-5" /></button>
                  </div>
                </div>
                {fields[`blocks.${index}`] && <p className="text-danger">{fields[`blocks.${index}`]}</p>}
                {open && (() => {
                  const change = (part: object) => setItems((all) => all.map((item) => (item.id === id ? { id, block: { ...item.block, ...part } as Block } : item)));
                  return <><SectionFields block={block} errorAt={errorAt} {...choices} change={change} /><LookFields look={block.look} change={change} /></>;
                })()}
              </section>
              {place < items.length && picker(place)}
            </div>
          );
        })}
      </div>
      {picker(items.length)}
      {adding !== items.length && <button type="button" disabled={full} onClick={() => setAdding(items.length)} className={wideButton}><Plus aria-hidden className="size-5" />Add a section</button>}
      <input type="hidden" name="blocks" value={JSON.stringify(items.map(({ block }) => cleaned(block)))} />
    </fieldset>
  );
}
