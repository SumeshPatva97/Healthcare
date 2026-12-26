import type { Transaction } from "../../lib/services.js";
import { readSetting } from "../settings/settings.js";
import { TEMPLATES, type TemplateKey, type Values } from "./templates.js";

/** What a message is about, by public ID. Names, amounts and links are read when it is sent, so they are not copied here. */
export type About = { order: string } | { quote: string } | { grievance: string } | { lead: string } | { business: string } | { privacyRequest: string };
export type Message = {
  template: TemplateKey;
  about: About;
  to: { email?: string | null; phone?: string | null };
  /** Tells apart events that can happen more than once. For a refund, return or bank transfer: its public ID, which also finds its amount and note, with `:` and more text when it happens again. */
  key?: string;
  /** Values for the text that cannot be read later, such as a reason. Never a secret, code or bank detail. */
  extra?: Values;
};
export type SavedData = About & { key?: string; extra: Values };

/**
 * Saves a message to be sent. Call it in the transaction of the event it tells about, so neither exists without the other.
 * The same event is saved once for each person and channel, however often this runs. A phone number is only used by messages that have an SMS text.
 */
export async function notify(tx: Transaction, { template, about, to, key, extra = {} }: Message): Promise<void> {
  const [id] = Object.values(about);
  const eventKey = [template, id, key].filter(Boolean).join(":");
  const data = { ...about, ...(key && { key }), extra };
  const rows = [
    ...(to.email ? [{ channel: "EMAIL" as const, recipient: to.email }] : []),
    ...(to.phone && TEMPLATES[template].sms ? [{ channel: "SMS" as const, recipient: to.phone }] : []),
  ].map((row) => ({ ...row, eventKey, template, data }));
  await tx.notificationOutbox.createMany({ data: rows, skipDuplicates: true });
}

/** Tells the team, at the business email address in Settings. Without an address, staff still see the event in the admin panel. */
export async function notifyStaff(tx: Transaction, message: Omit<Message, "to">): Promise<void> {
  const { email } = await readSetting(tx, "business");
  if (email) await notify(tx, { ...message, to: { email } });
}
