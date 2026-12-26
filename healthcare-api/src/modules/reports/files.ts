import type { Response } from "express";
import { z } from "../../http/openapi.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { toCsv, toXlsx, type Cell, type FileFormat, type Sheet } from "../../lib/spreadsheet.js";
import { staffActor } from "../access/actor.js";
import type { StaffPrincipal } from "../access/staff-principal.js";
import { writeAudit, type RequestMeta } from "../audit/audit.js";

export const fileFormat = z.enum(["csv", "xlsx"]);
/** More rows would hold up the API for everyone. */
export const MAX_ROWS = 20_000;

const TYPES: Record<FileFormat, string> = { csv: "text/csv; charset=utf-8", xlsx: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" };

type Download = {
  caller: { staff: StaffPrincipal; meta: RequestMeta; res: Response };
  format: FileFormat;
  /** Without an ending, such as "healtheasy-orders-2026-12-01-2026-12-31". */
  fileName: string;
  audit: { action: string; entity: { type: string; id?: string | null }; changes: Record<string, unknown> };
  sheets: () => Promise<Sheet[]>;
};

/** Makes a file for a member of staff. Nothing is sent unless the download is in the audit log (REP-2). */
export async function sendFile({ db, rateLimiter }: Services, { caller: { staff, meta, res }, format, fileName, audit, sheets }: Download): Promise<Buffer> {
  if (!(await rateLimiter.allow(`export:${staff.id}`, 60, 3600))) throw new AppError("RATE_LIMITED", "You have made many files in the last hour. Please try again later.");
  const content = await sheets();
  const rows = content.reduce((sum, sheet) => sum + sheet.rows.length, 0);
  if (content.some((sheet) => sheet.rows.length > MAX_ROWS)) throw new AppError("CONFLICT", `This file would have more than ${MAX_ROWS.toLocaleString("en-IN")} rows. Choose a shorter period.`);
  // The mark at the start makes Excel read names in any language correctly.
  const file = format === "csv" ? Buffer.from(`\uFEFF${toCsv(content)}`) : toXlsx(content);
  await writeAudit(db, meta, { actor: staffActor(staff), ...audit, changes: { ...audit.changes, format, rows } });
  res.setHeader("Content-Type", TYPES[format]);
  res.setHeader("Content-Disposition", `attachment; filename="${fileName}.${format}"`);
  return file;
}

export type { Cell, Sheet };
