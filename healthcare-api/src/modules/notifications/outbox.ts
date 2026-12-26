import type { NotificationOutbox, Prisma } from "../../generated/prisma/client.js";
import { addDays } from "../../lib/dates.js";
import type { Database, Services } from "../../lib/services.js";
import type { SavedData } from "./notify.js";
import { TEMPLATES, defaultText, render, type TemplateKey } from "./templates.js";
import { readValues } from "./values.js";

const MINUTE = 60_000;
/** How long to wait after each failed try. The try after the last one is final. */
const WAITS = [1, 5, 15, 60, 240];
/** A worker that stops in the middle of sending gives the message up after this long. */
const CLAIM_MS = 10 * MINUTE;
const BATCH = 100;

type Sender = Pick<Services, "db" | "logger" | "keys" | "messenger" | "config">;

/** Sends one message, or returns false when it is switched off or no longer fits. */
async function send(services: Sender, { template, channel, recipient, data }: NotificationOutbox): Promise<boolean> {
  if (!(template in TEMPLATES)) return false;
  const key = template as TemplateKey;
  const saved = await services.db.notificationTemplate.findUnique({ where: { key_channel: { key, channel } } });
  const text = saved ?? defaultText(key, channel);
  if (!text || saved?.enabled === false) return false;
  const values = await readValues(services, key, data as unknown as SavedData);
  if (!values) return false;
  const body = render(text.body, values);
  if (channel === "EMAIL") {
    await services.messenger.email({ to: recipient, subject: render(text.subject ?? "", values).replaceAll(/\s+/g, " "), text: body });
  } else {
    // The rupee sign would more than halve how much fits in one SMS.
    await services.messenger.sms({ to: recipient, text: body.replaceAll("₹", "Rs "), ...(saved?.dltTemplateId && { dltTemplateId: saved.dltTemplateId }) });
  }
  return true;
}

/**
 * Sends messages that are due. Each is first claimed with one update, so two workers never send the same one.
 * `only` limits it to some of them, for tests.
 */
export async function sendOutbox(services: Sender, only: Prisma.NotificationOutboxWhereInput = {}): Promise<{ sent: number; failed: number }> {
  const { db, logger } = services;
  const due = await db.notificationOutbox.findMany({ where: { AND: [only, { status: "PENDING", nextAttemptAt: { lte: new Date() } }] }, orderBy: [{ nextAttemptAt: "asc" }, { id: "asc" }], take: BATCH });
  const result = { sent: 0, failed: 0 };
  for (const row of due) {
    const { id, attempts } = row;
    const claimed = await db.notificationOutbox.updateMany({
      where: { id, status: "PENDING", attempts },
      data: { attempts: attempts + 1, nextAttemptAt: new Date(Date.now() + CLAIM_MS) },
    });
    if (!claimed.count) continue;
    try {
      const sent = await send(services, row);
      await db.notificationOutbox.update({ where: { id }, data: sent ? { status: "SENT", sentAt: new Date(), lastError: null } : { status: "SKIPPED" } });
      if (sent) result.sent += 1;
    } catch (error) {
      // Providers like to repeat the address in their errors.
      const lastError = String((error as Error | null)?.message ?? error).replaceAll(row.recipient, "[recipient]").slice(0, 300);
      const wait = WAITS[attempts];
      await db.notificationOutbox.update({ where: { id }, data: { lastError, ...(wait ? { nextAttemptAt: new Date(Date.now() + wait * MINUTE) } : { status: "FAILED" }) } });
      logger.warn({ message: row.publicId, template: row.template, attempts: attempts + 1, lastError }, wait ? "A message was not sent and will be tried again" : "A message was given up");
      result.failed += 1;
    }
  }
  return result;
}

/** Messages hold an address or phone number, so finished ones are not kept for long. */
export async function cleanOutbox(db: Database): Promise<number> {
  const { count } = await db.notificationOutbox.deleteMany({
    where: {
      OR: [
        { status: { not: "PENDING" }, createdAt: { lt: addDays(new Date(), -90) } },
        // The person may have asked us to delete exactly this address.
        { status: { in: ["SENT", "SKIPPED"] }, template: { startsWith: "privacy." } },
      ],
    },
  });
  return count;
}
