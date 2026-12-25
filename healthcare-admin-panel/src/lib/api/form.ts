/** What a form action returns to its form. */
export type FormState = {
  ok?: boolean;
  message?: string;
  /** Error text by field name. */
  fields?: Record<string, string>;
  /** What the person typed, so an error does not empty the form. Never includes passwords or codes. */
  values?: Record<string, string>;
  /** The action needs a new 2FA code before it can go ahead. */
  needsCode?: boolean;
};

export type FormAction = (state: FormState, form: FormData) => Promise<FormState>;

const PRIVATE = /password|token|^code$|twoFactorCode/i;

export function typedValues(form: FormData): Record<string, string> {
  return Object.fromEntries([...form].flatMap(([name, value]) => (typeof value === "string" && !PRIVATE.test(name) && !name.startsWith("$") ? [[name, value]] : [])));
}

export function textFrom(form: FormData, name: string): string {
  const value = form.get(name);
  return typeof value === "string" ? value : "";
}

/** An empty box means "nothing", which the API expects as null. */
export const optionalFrom = (form: FormData, name: string): string | null => textFrom(form, name).trim() || null;

type ApiError = { error: { code: string; message: string; fields?: { path: string; message: string }[] } };
type ApiResult = { error?: unknown; response: Response };

const isApiError = (value: unknown): value is ApiError =>
  typeof (value as ApiError | undefined)?.error?.code === "string" && typeof (value as ApiError).error.message === "string";

/** Runs an API call for a form and turns any failure into words. */
export async function submit(form: FormData, call: () => Promise<ApiResult>, success: string): Promise<FormState> {
  const values = typedValues(form);
  let result: ApiResult;
  try {
    result = await call();
  } catch {
    return { message: "The server could not be reached. Please try again.", values };
  }
  if (result.response.ok) return { ok: true, message: success };
  if (!isApiError(result.error)) return { message: "Something went wrong. Please try again.", values };
  const { code, message, fields = [] } = result.error.error;
  return {
    message,
    values,
    fields: Object.fromEntries(fields.map((field) => [field.path, field.message])),
    ...(code === "REAUTHENTICATION_REQUIRED" && { needsCode: true }),
  };
}
