"use client";

import { createContext, useActionState, useContext, useEffect, useRef, type ComponentProps, type ReactNode } from "react";
import type { FormAction, FormState } from "@/lib/api/form";
import { Button } from "./button";
import { Field } from "./field";
import { CheckboxField, SelectField, TextAreaField } from "./more-fields";

export const FormContext = createContext<FormState>({});
export const useFormResult = () => useContext(FormContext);

type ActionFormProps = {
  action: FormAction;
  submitLabel: ReactNode;
  variant?: ComponentProps<typeof Button>["variant"];
  children?: ReactNode;
  className?: string;
  /** Leaves all checks to the API, for a form with parts that can be hidden. */
  noValidate?: boolean;
  /** Where to go next, shown after a success. */
  done?: ReactNode;
};

/** A form that shows progress, puts errors next to their fields and asks for a 2FA code when the action needs one. */
export function ActionForm({ action, submitLabel, variant, children, className = "space-y-5", noValidate, done }: ActionFormProps) {
  const [state, submitAction, pending] = useActionState(action, {});
  const form = useRef<HTMLFormElement>(null);

  // After an error, move to the first box that needs attention.
  useEffect(() => {
    if (state.fields || state.needsCode) form.current?.querySelector<HTMLElement>("[aria-invalid=true], [name=twoFactorCode]")?.focus();
  }, [state]);

  return (
    <FormContext value={state}>
      <form ref={form} action={submitAction} className={className} noValidate={noValidate}>
        {children}
        {(state.needsCode || state.fields?.twoFactorCode) && (
          <Field label="Two-factor code" name="twoFactorCode" required autoComplete="one-time-code" error={state.fields?.twoFactorCode} hint="Open your authenticator app and enter the current code." />
        )}
        <p role="status" className={state.message ? (state.ok ? "text-success" : "text-danger") : "sr-only"}>
          {state.message} {state.ok && done}
        </p>
        <Button type="submit" variant={variant} loading={pending}>
          {pending ? "Please wait" : submitLabel}
        </Button>
      </form>
    </FormContext>
  );
}

type Named = { name: string };

/** The same fields as in ./field and ./more-fields, connected to the errors of the form around them. */
export function FormField({ name, defaultValue, ...props }: ComponentProps<typeof Field> & Named) {
  const { fields, values } = useFormResult();
  return <Field {...props} name={name} error={fields?.[name]} defaultValue={values?.[name] ?? defaultValue} />;
}

export function FormSelect({ name, defaultValue, ...props }: ComponentProps<typeof SelectField> & Named) {
  const { fields, values } = useFormResult();
  const value = values?.[name] ?? defaultValue;
  // React empties a form after its action. A new key makes the list start from the kept value.
  return <SelectField key={String(value)} {...props} name={name} error={fields?.[name]} defaultValue={value} />;
}

export function FormTextArea({ name, defaultValue, ...props }: ComponentProps<typeof TextAreaField> & Named) {
  const { fields, values } = useFormResult();
  return <TextAreaField {...props} name={name} error={fields?.[name]} defaultValue={values?.[name] ?? defaultValue} />;
}

export function FormCheckbox({ name, defaultChecked = false, ...props }: ComponentProps<typeof CheckboxField> & Named) {
  const { fields, values } = useFormResult();
  // An unticked box is not sent at all, so its absence from the kept values means "off".
  const checked = values ? values[name] === "on" : defaultChecked;
  return <CheckboxField key={String(checked)} {...props} name={name} error={fields?.[name]} defaultChecked={checked} />;
}
