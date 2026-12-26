import type { Prisma } from "../../generated/prisma/client.js";
import { addDays, indiaDate, toDay } from "../../lib/dates.js";
import type { Services } from "../../lib/services.js";
import { publishScheduledPages } from "../cms/pages.js";
import { cleanLogins } from "../identity/clean-up.js";
import { sendFollowUpReminders } from "../leads/leads.js";
import { cleanOutbox, sendOutbox } from "../notifications/outbox.js";
import { cleanCheckout, closeUnpaidOrders, findMissedPayments, sendRefunds } from "../orders/jobs.js";
import { expireQuotes } from "../quotes/quotes.js";
import { removeUnusedPhotos } from "../returns/photos.js";
import { readSetting } from "../settings/settings.js";
import { findStockDifferences, releaseExpiredReservations } from "../stock/stock.js";

export type Job = { name: string; everySeconds: number; run(services: Services): Promise<Prisma.InputJsonObject> };

const MINUTE = 60;
export const JOBS: Job[] = [
  {
    name: "scheduled-pages",
    everySeconds: 20,
    run: async ({ db }) => ({ published: await publishScheduledPages(db) }),
  },
  {
    name: "expired-reservations",
    everySeconds: 30,
    run: async ({ db }) => ({ released: await releaseExpiredReservations(db) }),
  },
  { name: "messages", everySeconds: 5, run: (services) => sendOutbox(services) },
  { name: "follow-up-reminders", everySeconds: MINUTE, run: async ({ db }) => ({ sent: await sendFollowUpReminders(db) }) },
  { name: "unpaid-orders", everySeconds: 30, run: closeUnpaidOrders },
  { name: "refunds", everySeconds: 20, run: sendRefunds },
  { name: "missed-payments", everySeconds: 10 * MINUTE, run: findMissedPayments },
  { name: "expired-quotes", everySeconds: 60 * MINUTE, run: async ({ db }) => ({ expired: await expireQuotes(db) }) },
  {
    name: "clean-up",
    everySeconds: 24 * 60 * MINUTE,
    run: async (services) => ({ ...(await cleanCheckout(services)), messages: await cleanOutbox(services.db), photos: await removeUnusedPhotos(services), logins: await cleanLogins(services.db) }),
  },
  {
    name: "stock-check",
    everySeconds: 24 * 60 * MINUTE,
    async run({ db, logger }) {
      const differences = await findStockDifferences(db);
      if (differences.length) logger.error({ differences: differences.slice(0, 50) }, "Stock does not match its movements");
      return { differences: differences.slice(0, 50) };
    },
  },
  {
    name: "near-expiry",
    everySeconds: 24 * 60 * MINUTE,
    async run({ db, logger }) {
      const { nearExpiryDays } = await readSetting(db, "stock");
      const limit = addDays(indiaDate(), nearExpiryDays);
      const batches = await db.batch.count({ where: { status: { not: "RECALLED" }, expiresOn: { lte: limit }, levels: { some: { onHand: { gt: 0 } } } } });
      if (batches) logger.warn({ batches, before: toDay(limit) }, "Batches are close to expiry");
      return { batches };
    },
  },
];

/** A run that has not finished after this long is taken to have crashed. */
const STUCK_MS = 10 * 60_000;

/**
 * Runs a job if it is due and no other worker has taken it. The claim is one update,
 * so two workers can run side by side. Returns false when there was nothing to do.
 */
export async function runIfDue(services: Services, job: Job, now = new Date()): Promise<boolean> {
  const { db, logger } = services;
  await db.jobRun.createMany({ data: [{ name: job.name, startedAt: new Date(0), finishedAt: new Date(0) }], skipDuplicates: true });
  const claimed = await db.jobRun.updateMany({
    where: {
      name: job.name,
      OR: [
        { finishedAt: { not: null }, startedAt: { lte: new Date(now.getTime() - job.everySeconds * 1000) } },
        { finishedAt: null, startedAt: { lte: new Date(now.getTime() - STUCK_MS) } },
      ],
    },
    data: { startedAt: now, finishedAt: null },
  });
  if (!claimed.count) return false;
  try {
    const result = await job.run(services);
    await db.jobRun.update({ where: { name: job.name }, data: { finishedAt: new Date(), result } });
  } catch (error) {
    logger.error({ err: error, job: job.name }, "A regular job failed");
    await db.jobRun.update({ where: { name: job.name }, data: { finishedAt: new Date(), result: { failed: true } } });
  }
  return true;
}
