"use client";

import { unstable_rethrow } from "next/navigation";
import { createContext, useActionState, useContext, useEffect, useLayoutEffect, useRef, type ChangeEvent, type ComponentProps, type ReactNode } from "react";
import { typedValues, type FormAction, type FormState } from "@/lib/api/form";
import { Button } from "./button";
import { Field } from "./field";
import { SelectField, TextAreaField } from "./more-fields";

const FormContext = createContext<FormState>({});
export const useFormResult = () => useContext(FormContext);

type ActionFormProps = {
  action: FormAction;
  submitLabel: string;
  variant?: ComponentProps<typeof Button>["variant"];
  children?: ReactNode;
  className?: string;
  /** React empties a form after its action. Forms with tick boxes must keep showing what was saved. */
  keepValues?: boolean;
  /** For long forms: the button stays in view at the bottom of the screen. */
  sticky?: boolean;
};

/** A form that shows progress, puts errors next to their fields and asks for a 2FA code when the action needs one. */
export function ActionForm({ action, submitLabel, variant, children, className = "space-y-5", keepValues, sticky }: ActionFormProps) {
  const form = useRef<HTMLFormElement>(null);
  const unseen = useRef<string>(undefined);
  const run: FormAction = async (previous, data) => {
    let next: FormState;
    try {
      next = await action(previous, data);
    } catch (error) {
      unstable_rethrow(error);
      // A lost connection must not replace the page, and with it everything that was typed.
      next = { message: "This may not have been saved. Check your connection and try again.", values: typedValues(data) };
    }
    unseen.current = next.ok ? next.message : undefined;
    return next;
  };
  // The server needs the action itself, so that the form also works without JavaScript.
  const [state, submitAction, pending] = useActionState(typeof window === "undefined" ? action : run, {});

  // Some forms disappear when they succeed, such as "Approve refund". Then the layout reads their message out, and the keyboard stays near.
  useEffect(() => {
    unseen.current = undefined;
  }, [state]);
  useLayoutEffect(() => {
    const element = form.current;
    return () => {
      const message = unseen.current;
      if (!message || !element) return;
      const hadFocus = element.contains(document.activeElement);
      const around: HTMLElement[] = [];
      for (let parent = element.parentElement; parent && parent !== document.body; parent = parent.parentElement) around.push(parent);
      // At this point the form is still on the page.
      setTimeout(() => {
        const status = document.getElementById("announcements");
        if (status) status.textContent = message;
        const nearest = around.find((parent) => parent.isConnected);
        if (!hadFocus || !nearest || document.activeElement !== document.body) return;
        if (nearest.tabIndex < 0) nearest.tabIndex = -1;
        nearest.focus({ preventScroll: true });
      });
    };
  }, []);

  // After an error, move to the first box that needs attention.
  useEffect(() => {
    if (state.fields || state.needsCode) form.current?.querySelector<HTMLElement>("[aria-invalid=true], [name=twoFactorCode]")?.focus();
  }, [state]);

  const end = (
    <>
      <p role="status" className={state.message ? (state.ok ? "text-success" : "text-danger") : "sr-only"}>
        {state.message}
      </p>
      <Button type="submit" variant={variant} loading={pending}>
        {pending ? "Please wait" : submitLabel}
      </Button>
    </>
  );

  return (
    <FormContext value={state}>
      <form ref={form} action={submitAction} onReset={keepValues ? (event) => event.preventDefault() : undefined} className={className}>
        {children}
        {(state.needsCode || state.fields?.twoFactorCode) && (
          <Field label="Two-factor code" name="twoFactorCode" required autoComplete="one-time-code" error={state.fields?.twoFactorCode} hint="Open your authenticator app and enter the current code." />
        )}
        {sticky ? <div className="sticky bottom-0 flex flex-wrap items-center gap-3 border-t border-line bg-surface py-3">{end}</div> : end}
      </form>
    </FormContext>
  );
}

type Named = { name: string };

/** The same fields as in ./field and ./more-fields, connected to the errors of the form around them. */
export function FormField({ name, defaultValue, ...props }: ComponentProps<typeof Field> & Named) {
  const { fields, values } = useFormResult();
  // Next.js refuses a larger request before the action can explain why.
  const checkSize = ({ target }: ChangeEvent<HTMLInputElement>) => target.setCustomValidity((target.files?.[0]?.size ?? 0) > 5 * 1024 * 1024 ? "The file is too big. Use a file of 5 MB or less." : "");
  return <Field {...props} name={name} error={fields?.[name]} defaultValue={values?.[name] ?? defaultValue} onChange={props.type === "file" ? checkSize : props.onChange} />;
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
