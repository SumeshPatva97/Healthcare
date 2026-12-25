import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes, type TextareaHTMLAttributes } from "react";

type Common = { label: string; hint?: string; error?: string };
const box = (error?: string) => `w-full rounded-xl border bg-surface px-3 text-ink ${error ? "border-danger" : "border-control"}`;

function Label({ htmlFor, label, required }: { htmlFor: string; label: string; required?: boolean }) {
  return (
    <label htmlFor={htmlFor} className="mb-1.5 block font-semibold">
      {label}
      {!required && <span className="font-normal text-muted"> (optional)</span>}
    </label>
  );
}

function Note({ id, hint, error }: { id: string; hint?: string; error?: string }) {
  const note = error ?? hint;
  return note ? <p id={id} className={`mt-1.5 text-sm ${error ? "text-danger" : "text-muted"}`}>{note}</p> : null;
}

type SelectFieldProps = Omit<SelectHTMLAttributes<HTMLSelectElement>, "id"> & Common & { options: { value: string; label: string }[]; /** For filters, where "(optional)" goes without saying. An empty choice such as "All brands" must not be `required`: browsers would refuse to send the form. */ filter?: boolean };

export function SelectField({ label, hint, error, required, filter, options, ...props }: SelectFieldProps) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} required={required || filter} />
      <select id={id} required={required} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-note` : undefined} className={`min-h-11 ${box(error)}`} {...props}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>{option.label}</option>
        ))}
      </select>
      <Note id={`${id}-note`} hint={hint} error={error} />
    </div>
  );
}

type TextAreaFieldProps = Omit<TextareaHTMLAttributes<HTMLTextAreaElement>, "id"> & Common;

export function TextAreaField({ label, hint, error, required, rows = 3, ...props }: TextAreaFieldProps) {
  const id = useId();
  return (
    <div>
      <Label htmlFor={id} label={label} required={required} />
      <textarea id={id} rows={rows} required={required} aria-invalid={error ? true : undefined} aria-describedby={error || hint ? `${id}-note` : undefined} className={`py-2 ${box(error)}`} {...props} />
      <Note id={`${id}-note`} hint={hint} error={error} />
    </div>
  );
}

type CheckboxFieldProps = Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "type"> & { label: ReactNode; error?: string };

export function CheckboxField({ label, error, ...props }: CheckboxFieldProps) {
  const id = useId();
  return (
    <div>
      <div className="flex min-h-11 items-center gap-3">
        <input id={id} type="checkbox" aria-invalid={error ? true : undefined} aria-describedby={error ? `${id}-note` : undefined} className="size-5 shrink-0 accent-accent" {...props} />
        <label htmlFor={id}>{label}</label>
      </div>
      <Note id={`${id}-note`} error={error} />
    </div>
  );
}
