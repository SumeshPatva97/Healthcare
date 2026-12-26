"use client";

import { useFormResult } from "./action-form";

/** One tick box inside a form. After an error it keeps what was chosen. */
export function Tick({ name, label, hint, defaultChecked }: { name: string; label: string; hint?: string; defaultChecked?: boolean }) {
  const { values } = useFormResult();
  return (
    <label className="flex min-h-11 items-center gap-3">
      <input type="checkbox" name={name} value="yes" defaultChecked={values ? values[name] === "yes" : defaultChecked} className="size-5 accent-accent" />
      <span>
        {label}
        {hint && <span className="block text-sm text-muted">{hint}</span>}
      </span>
    </label>
  );
}
