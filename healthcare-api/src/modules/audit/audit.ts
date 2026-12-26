import type { Prisma } from "../../generated/prisma/client.js";
import type { Transaction } from "../../lib/services.js";

export type RequestMeta = { requestId: string; ip: string | null; userAgent: string | null };
export type Actor = { type: "STAFF" | "CUSTOMER"; id: string } | { type: "ANONYMOUS" | "SYSTEM" };

export type AuditEntry = {
  actor: Actor;
  /** Module and event, such as "employee.disabled". */
  action: string;
  entity: { type: string; id?: string | null };
  changes?: Record<string, unknown>;
};

const SECRET = /password|secret|token|otp|code|hash|cookie/i;
const PERSONAL = /email|phone|name|address|line1|line2/i;

function maskText(value: string): string {
  const at = value.indexOf("@");
  if (at > 0) return `${value[0]}***${value.slice(at)}`;
  return value.length > 6 ? `***${value.slice(-3)}` : "***";
}

/** Secrets are dropped and personal details masked, so the log can be kept longer than the data it describes. */
export function maskChanges(value: unknown, field = ""): unknown {
  if (value === null || value === undefined) return null;
  if (SECRET.test(field)) return "[removed]";
  if (Array.isArray(value)) return value.map((item) => maskChanges(item, field));
  if (typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, maskChanges(item, key === "from" || key === "to" ? field : key)]),
    );
  }
  return typeof value === "string" && PERSONAL.test(field) ? maskText(value) : value;
}

/** Needs the transaction of the change it describes, so neither can be saved without the other. */
export async function writeAudit(tx: Transaction, meta: RequestMeta | null, entry: AuditEntry): Promise<void> {
  const { actor, action, entity, changes } = entry;
  await tx.auditLog.create({
    data: {
      actorType: actor.type,
      actorId: "id" in actor ? actor.id : null,
      action,
      entityType: entity.type,
      entityId: entity.id ?? null,
      ...(changes && { changes: maskChanges(changes) as Prisma.InputJsonObject }),
      requestId: meta?.requestId ?? null,
      ip: meta?.ip ?? null,
      userAgent: meta?.userAgent ?? null,
    },
  });
}

/** Lists only the fields that differ. Returns null when nothing changed. */
export function diff<T extends Record<string, unknown>>(before: T, after: Partial<T>): Record<string, { from: unknown; to: unknown }> | null {
  const changed = Object.entries(after).filter(([key, value]) => value !== undefined && value !== before[key]);
  return changed.length ? Object.fromEntries(changed.map(([key, to]) => [key, { from: before[key] ?? null, to }])) : null;
}
