import "server-only";

/** Sends a file as it is. The generated types describe a raw body as text. */
export const rawFile = (file: FormDataEntryValue | null) => ({
  body: file as unknown as string,
  bodySerializer: (body: unknown) => body as File,
  headers: { "Content-Type": "application/octet-stream" },
});
