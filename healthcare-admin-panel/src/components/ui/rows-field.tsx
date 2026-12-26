"use client";

import { ArrowUp, Plus, Trash2 } from "lucide-react";
import { useId, useState } from "react";
import { useFormResult } from "./action-form";

type Row = Record<string, string>;
type ColumnDef = { key: string; label: string; type?: "number" | "text"; inputMode?: "decimal"; wide?: boolean };
type RowsFieldProps = { name: string; legend: string; addLabel: string; columns: ColumnDef[]; rows: Row[]; max?: number; hint?: string };

const iconButton = "inline-flex size-11 shrink-0 items-center justify-center rounded-xl border border-control bg-surface hover:bg-raised disabled:opacity-40";

/** A short table people can add to, reorder and remove from. It is sent as one JSON value. */
export function RowsField({ name, legend, addLabel, columns, rows, max = 100, hint }: RowsFieldProps) {
  const [items, setItems] = useState(() => rows.map((row, id) => ({ id, row })));
  const [nextId, setNextId] = useState(rows.length);
  const { fields = {} } = useFormResult();
  const hintId = useId();
  const change = (id: number, key: string, value: string) => setItems((all) => all.map((item) => (item.id === id ? { ...item, row: { ...item.row, [key]: value } } : item)));
  const add = () => {
    setItems((all) => [...all, { id: nextId, row: Object.fromEntries(columns.map(({ key }) => [key, ""])) }]);
    setNextId((id) => id + 1);
  };
  const raise = (index: number) => setItems((all) => all.map((item, at) => (at === index - 1 ? all[index]! : at === index ? all[index - 1]! : item)));
  return (
    <fieldset aria-describedby={hint ? hintId : undefined}>
      <legend className="mb-1.5 font-semibold">{legend}</legend>
      {hint && <p id={hintId} className="mb-2 text-sm text-muted">{hint}</p>}
      <ol className="space-y-2">
        {items.map(({ id, row }, index) => (
          <li key={id} className="flex flex-wrap items-start gap-2">
            {columns.map(({ key, label, type = "text", inputMode, wide }) => {
              const error = fields[`${name}.${index}.${key}`];
              return (
                <label key={key} className={`block min-w-32 flex-1 ${wide ? "basis-60" : "basis-32"}`}>
                  <span className="mb-1 block text-sm text-muted">{label}<span className="sr-only">, row {index + 1}</span></span>
                  <input
                    type={type}
                    inputMode={inputMode}
                    value={row[key] ?? ""}
                    aria-invalid={error ? true : undefined}
                    onChange={(event) => change(id, key, event.target.value)}
                    className={`min-h-11 w-full rounded-xl border bg-surface px-3 ${error ? "border-danger" : "border-control"}`}
                  />
                  {error && <span className="mt-1 block text-sm text-danger">{error}</span>}
                </label>
              );
            })}
            <span className="flex gap-2 pt-6">
              <button type="button" className={iconButton} disabled={index === 0} onClick={() => raise(index)} aria-label={`Move row ${index + 1} up`}><ArrowUp aria-hidden className="size-5" /></button>
              <button type="button" className={iconButton} onClick={() => setItems((all) => all.filter((item) => item.id !== id))} aria-label={`Remove row ${index + 1}`}><Trash2 aria-hidden className="size-5" /></button>
            </span>
          </li>
        ))}
      </ol>
      {fields[name] && <p className="mt-1.5 text-sm text-danger">{fields[name]}</p>}
      <button type="button" onClick={add} disabled={items.length >= max} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-xl border border-control bg-surface px-4 font-semibold hover:bg-raised disabled:opacity-40">
        <Plus aria-hidden className="size-5" />
        {addLabel}
      </button>
      <input type="hidden" name={name} value={JSON.stringify(items.map(({ row }) => row))} />
    </fieldset>
  );
}
