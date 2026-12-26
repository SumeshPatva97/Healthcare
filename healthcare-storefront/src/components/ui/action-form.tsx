"use client";

import { unstable_rethrow } from "next/navigation";
import { createContext, useActionState, useContext, useEffect, useLayoutEffect, useRef, type ComponentProps, type FormEvent, type ReactNode } from "react";
import { typedValues, type FormAction, type FormState } from "@/lib/api/form";
import { Button } from "./button";
import { Field } from "./field";
import { CheckboxField, SelectField, TextAreaField } from "./more-fields";

export const FormContext = createContext<FormState>({});
export const useFormResult = () => useContext(FormContext);

const MAX_FILE_BYTES = 5 * 1024 * 1024;

/** The website itself can be out of reach, too. Without this, a lost connection would replace the page and everything typed in it. */
export async function sendSafely(action: FormAction, state: FormState, form: FormData): Promise<FormState> {
  const tooBig = [...form].find(([, value]) => value instanceof File && value.size > MAX_FILE_BYTES);
  if (tooBig) return { message: "The file is too big.", fields: { [tooBig[0]]: "Use a file of 5 MB or less." }, values: typedValues(form) };
  try {
    return await action(state, form);
  } catch (error) {
    unstable_rethrow(error);
    return { message: "This could not be sent. Check your connection and try again. If it still fails, open the page again.", values: typedValues(form) };
  }
}

const RECENT_MS = 3000;

/** Runs the action of a form, and looks after the keyboard and the message if the form goes away with the thing it changed. */
export function useFormAction(action: FormAction) {
  const form = useRef<HTMLFormElement>(null);
  const last = useRef<{ message?: string; at: number }>({ at: 0 });
  async function run(state: FormState, data: FormData) {
    const result = await sendSafely(action, state, data);
    last.current = { message: result.ok ? result.message : undefined, at: Date.now() };
    return result;
  }
  // The server needs the action itself, so that the form also works without JavaScript.
  const [state, submitAction, pending] = useActionState(typeof window === "undefined" ? action : run, {});

  useLayoutEffect(() => {
    const element = form.current;
    return () => {
      const { message, at } = last.current;
      const used = document.activeElement;
      if (!message || Date.now() - at > RECENT_MS || !element?.contains(used) || used?.closest("a")) return;
      const around: HTMLElement[] = [];
      for (let parent = element.parentElement; parent; parent = parent.parentElement) around.push(parent);
      // The page is not changed yet at this point.
      setTimeout(() => {
        const status = document.getElementById("page-status");
        if (status) status.textContent = message;
        if (document.activeElement !== document.body) return;
        const nearest = around.find((parent) => parent.isConnected);
        if (nearest && nearest !== document.body) nearest.tabIndex = -1;
        nearest?.focus({ preventScroll: true });
      });
    };
  }, []);

  // The button stays reachable while it works, because switching it off would drop the keyboard focus.
  const onSubmit = (event: FormEvent) => {
    if (pending) event.preventDefault();
  };
  return { state, pending, form: { ref: form, action: submitAction, onSubmit } };
}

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
  const { state, pending, form } = useFormAction(action);
  const { ref } = form;

  // After an error, move to the first box that needs attention.
  useEffect(() => {
    if (state.fields || state.needsCode) ref.current?.querySelector<HTMLElement>("[aria-invalid=true], [data-invalid] input:enabled, [name=twoFactorCode]")?.focus();
  }, [state, ref]);

  return (
    <FormContext value={state}>
      <form {...form} className={className} noValidate={noValidate}>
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
