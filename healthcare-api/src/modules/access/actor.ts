import { AppError } from "../../lib/errors.js";
import type { Actor } from "../audit/audit.js";
import { fieldError, isDuplicate } from "../customers/helpers.js";

export const staffActor = ({ publicId }: { publicId: string }): Actor => ({ type: "STAFF", id: publicId });

/** Turns a broken unique rule into a message beside the field. */
export async function uniqueField<T>(path: string, message: string, work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error) {
    if (isDuplicate(error)) throw fieldError(path, message);
    throw error;
  }
}

export function found<T>(row: T | null | undefined, name: string): T {
  if (!row) throw new AppError("NOT_FOUND", `We could not find this ${name}.`);
  return row;
}

export const STALE = "Someone else has just changed this. Refresh the page and try again.";
