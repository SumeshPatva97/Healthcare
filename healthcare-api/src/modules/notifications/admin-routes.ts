import { dateTime, idParams, listOf, pageOf, pageQuery, publicId } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import type { NotificationOutbox, NotificationTemplate } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services } from "../../lib/services.js";
import { found, STALE, staffActor } from "../access/actor.js";
import { diff, maskChanges, writeAudit } from "../audit/audit.js";
import { fieldError } from "../customers/helpers.js";
import { defaultText, PLACEHOLDERS, TEMPLATE_KEYS, TEMPLATES, textProblem, type Channel, type TemplateKey } from "./templates.js";

const channel = z.enum(["EMAIL", "SMS"]);
const messageText = z.object({ subject: z.string().nullable(), body: z.string() });
const textView = messageText
  .extend({
    channel,
    enabled: z.boolean(),
    dltTemplateId: z.string().nullable(),
    /** Staff have saved their own version. */
    changed: z.boolean(),
    default: messageText,
  })
  .openapi("MessageText");
const templateView = z
  .object({ key: z.enum(TEMPLATE_KEYS), label: z.string(), placeholders: z.array(z.object({ name: z.string(), description: z.string() })), texts: z.array(textView) })
  .openapi("MessageTemplate");

const messageStatus = z.enum(["PENDING", "SENT", "FAILED", "SKIPPED"]);
const messageView = z
  .object({
    id: publicId,
    label: z.string(),
    channel,
    /** Partly hidden. */
    recipient: z.string(),
    status: messageStatus,
    attempts: z.number(),
    nextAttemptAt: dateTime,
    lastError: z.string().nullable(),
    sentAt: dateTime.nullable(),
    createdAt: dateTime,
  })
  .openapi("OutgoingMessage");

const toText = (key: TemplateKey, way: Channel, saved: NotificationTemplate | undefined) => {
  const standard = defaultText(key, way);
  if (!standard) return [];
  const { subject, body, enabled, dltTemplateId } = saved ?? { ...standard, enabled: true, dltTemplateId: null };
  return [{ channel: way, subject, body, enabled, dltTemplateId, changed: Boolean(saved), default: standard }];
};
const toTemplate = (key: TemplateKey, saved: NotificationTemplate[]) => ({
  key,
  label: TEMPLATES[key].label,
  placeholders: TEMPLATES[key].placeholders.map((name) => ({ name, description: PLACEHOLDERS[name] })),
  texts: channel.options.flatMap((way) => toText(key, way, saved.find((row) => row.key === key && row.channel === way))),
});
const toMessage = (row: NotificationOutbox) => ({
  ...row,
  id: row.publicId,
  label: TEMPLATES[row.template as TemplateKey]?.label ?? row.template,
  recipient: String(maskChanges(row.recipient, "email")),
  nextAttemptAt: row.nextAttemptAt.toISOString(),
  sentAt: row.sentAt?.toISOString() ?? null,
  createdAt: row.createdAt.toISOString(),
});

const textParams = z.object({ key: z.enum(TEMPLATE_KEYS), channel });
/** Longer texts are split and paid for as several SMS. */
const SMS_MAX = 160;

export function notificationAdminRoutes({ db }: Services): RouteDefinition[] {
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/message-templates",
      summary: "The texts of all messages, with the standard text and the placeholders each may use",
      access: { kind: "staff", permission: "notifications:read" },
      responses: { 200: { description: "Every message the system sends", schema: z.object({ data: z.array(templateView) }) } },
      async handler() {
        const saved = await db.notificationTemplate.findMany();
        return { data: TEMPLATE_KEYS.map((key) => toTemplate(key, saved)) };
      },
    }),
    defineRoute({
      method: "put",
      path: "/v1/admin/message-templates/{key}/{channel}",
      summary: "Change the text of a message, or switch it off",
      access: { kind: "staff", permission: "notifications:update" },
      params: textParams,
      body: z.object({
        subject: z.string().trim().max(200, "Use 200 characters or fewer.").nullable(),
        body: z.string().trim().min(1, "This is required.").max(5000, "Use 5000 characters or fewer."),
        enabled: z.boolean(),
        dltTemplateId: z.string().trim().max(40, "Use 40 characters or fewer.").nullable(),
      }),
      responses: { 200: { description: "Saved", schema: templateView } },
      async handler({ staff, meta, params, body }) {
        const { key, channel } = params;
        const standard = found(defaultText(key, channel), "message");
        const isEmail = channel === "EMAIL";
        const data = { ...body, subject: isEmail ? body.subject : null, dltTemplateId: isEmail ? null : body.dltTemplateId || null };
        if (isEmail && !data.subject) throw fieldError("subject", "Write a subject.");
        if (!isEmail && data.body.length > SMS_MAX) throw fieldError("body", `Use ${SMS_MAX} characters or fewer for an SMS.`);
        for (const path of ["subject", "body"] as const) {
          const problem = textProblem(key, data[path] ?? "");
          if (problem) throw fieldError(path, problem);
        }
        return db.$transaction(async (tx) => {
          const where = { key_channel: { key, channel } };
          const before = await tx.notificationTemplate.findUnique({ where });
          const changes = diff<Record<string, unknown>>(before ?? { ...standard, enabled: true, dltTemplateId: null }, data);
          if (changes) {
            await tx.notificationTemplate.upsert({ where, create: { key, channel, ...data }, update: data });
            await writeAudit(tx, meta, { actor: staffActor(staff), action: "message_template.changed", entity: { type: "message_template", id: `${key}:${channel}` }, changes });
          }
          return toTemplate(key, await tx.notificationTemplate.findMany({ where: { key } }));
        });
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/admin/message-templates/{key}/{channel}",
      summary: "Go back to the standard text",
      access: { kind: "staff", permission: "notifications:delete" },
      params: textParams,
      responses: { 200: { description: "The standard text is used again", schema: templateView } },
      async handler({ staff, meta, params }) {
        const { key, channel } = params;
        found(defaultText(key, channel), "message");
        return db.$transaction(async (tx) => {
          const { count } = await tx.notificationTemplate.deleteMany({ where: { key, channel } });
          if (count) await writeAudit(tx, meta, { actor: staffActor(staff), action: "message_template.reset", entity: { type: "message_template", id: `${key}:${channel}` } });
          return toTemplate(key, await tx.notificationTemplate.findMany({ where: { key } }));
        });
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/admin/messages",
      summary: "Messages that were sent, are waiting or were given up, newest first",
      access: { kind: "staff", permission: "notifications:read" },
      query: z.object({ page: pageQuery.page, pageSize: pageQuery.pageSize, status: messageStatus.optional() }),
      responses: { 200: { description: "Messages, with partly hidden recipients", schema: listOf(messageView) } },
      async handler({ query }) {
        const { status, page, pageSize } = query;
        const where = status ? { status } : {};
        const [rows, total] = await Promise.all([db.notificationOutbox.findMany({ where, orderBy: { id: "desc" }, ...pageOf(query) }), db.notificationOutbox.count({ where })]);
        return { data: rows.map(toMessage), meta: { page, pageSize, total } };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/admin/messages/{id}/retry",
      summary: "Try to send a message again that was given up",
      access: { kind: "staff", permission: "notifications:update" },
      params: idParams,
      responses: { 200: { description: "It will be sent soon", schema: messageView } },
      handler: ({ staff, meta, params }) =>
        db.$transaction(async (tx) => {
          const row = found(await tx.notificationOutbox.findUnique({ where: { publicId: params.id } }), "message");
          const { count } = await tx.notificationOutbox.updateMany({ where: { id: row.id, status: "FAILED" }, data: { status: "PENDING", attempts: 0, nextAttemptAt: new Date() } });
          if (!count) throw new AppError("CONFLICT", STALE);
          await writeAudit(tx, meta, { actor: staffActor(staff), action: "message.retried", entity: { type: "message", id: row.publicId }, changes: { template: row.template, channel: row.channel } });
          return toMessage(await tx.notificationOutbox.findUniqueOrThrow({ where: { id: row.id } }));
        }),
    }),
  ];
}
