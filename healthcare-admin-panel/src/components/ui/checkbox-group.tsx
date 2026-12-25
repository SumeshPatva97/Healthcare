"use client";

import { useState } from "react";

type CheckboxGroupProps = { legend: string; name: string; selected: string[]; options: { value: string; label: string }[] };

/** Keeps its own state, so ticks are not lost when a form asks for a 2FA code. */
export function CheckboxGroup({ legend, name, selected, options }: CheckboxGroupProps) {
  const [ticked, setTicked] = useState(() => new Set(selected));
  const toggle = (value: string) =>
    setTicked((current) => {
      const next = new Set(current);
      if (!next.delete(value)) next.add(value);
      return next;
    });
  return (
    <fieldset>
      <legend className="sr-only">{legend}</legend>
      <div className="grid gap-1 sm:grid-cols-2">
        {options.map(({ value, label }) => (
          <label key={value} className="flex min-h-11 items-center gap-3 rounded-xl px-2 hover:bg-raised">
            <input type="checkbox" checked={ticked.has(value)} onChange={() => toggle(value)} className="size-5 accent-accent" />
            {label}
          </label>
        ))}
      </div>
      {/* React resets a form after its action, so the values are sent from the state and not from the boxes. */}
      {[...ticked].map((value) => <input key={value} type="hidden" name={name} value={value} />)}
    </fieldset>
  );
}
