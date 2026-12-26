import type { Lead, LeadActivityType, LeadSource, LeadStatus, Prisma } from "../../generated/prisma/client.js";
import type { Database, Transaction } from "../../lib/services.js";
import { found } from "../access/actor.js";
import { notify, notifyStaff } from "../notifications/notify.js";

export const CLOSED: LeadStatus[] = ["CONVERTED", "LOST"];

type Contact = { email: string | null; phone: string | null };
/** People with the same email or phone. Someone without either matches nobody. */
export const sameContact = ({ email, phone }: Contact) => ({ OR: [...(email ? [{ email }] : []), ...(phone ? [{ phone }] : [])] });

/** One lead at a time is created, so two messages from the same person at the same moment meet in one lead. */
const lockLeadCreation = (tx: Transaction) => tx.$queryRaw`SELECT \`key\` FROM settings WHERE \`key\` = 'leads' FOR UPDATE`;

/** Waits for anyone else who is changing this lead. Reads it again afterwards. */
export async function lockLead(tx: Transaction, where: Prisma.LeadWhereInput & { publicId: string }) {
  await tx.$queryRaw`SELECT id FROM leads WHERE public_id = ${where.publicId} FOR UPDATE`;
  return found(await tx.lead.findFirst({ where, include: { assignedStaff: true } }), "lead");
}

/** The newest open lead of this person or business. A locking read, because the caller's transaction may have started before the last lead was saved. */
export async function findOpenLead(tx: Transaction, { email, phone }: Contact, organisationId: bigint | null = null): Promise<Lead | null> {
  await lockLeadCreation(tx);
  const [row] = await tx.$queryRaw<{ id: bigint }[]>`
    SELECT id FROM leads WHERE status NOT IN ('CONVERTED', 'LOST') AND (email = ${email} OR phone = ${phone} OR organisation_id = ${organisationId})
    ORDER BY id DESC LIMIT 1 FOR UPDATE`;
  return row ? tx.lead.findUnique({ where: { id: row.id } }) : null;
}

export const addActivity = (
  tx: Transaction,
  leadId: bigint,
  type: LeadActivityType,
  { staffId = null, body = null, data }: { staffId?: bigint | null; body?: string | null; data?: Prisma.InputJsonObject } = {},
) => tx.leadActivity.create({ data: { leadId, type, staffId, body, ...(data && { data }) } });

export type NewLead = Contact & {
  source: LeadSource;
  name: string;
  company?: string | null;
  product?: { id: bigint; name: string } | null;
  message?: string | null;
  /** For a business application: the business, its owner and who looks after it. */
  business?: { id: bigint; customerId: bigint; assignedStaffId: bigint | null };
};

/** Creates a lead without looking for an earlier one. */
export async function createLead(tx: Transaction, { source, message = null, product, business, ...person }: NewLead, by: { staffId: bigint; assignedStaffId: bigint | null } | null = null): Promise<Lead> {
  const { name, email, phone } = person;
  return tx.lead.create({
    data: {
      ...person,
      source,
      productId: product?.id ?? null,
      organisationId: business?.id ?? null,
      customerId: business?.customerId ?? null,
      assignedStaffId: by ? by.assignedStaffId : (business?.assignedStaffId ?? null),
      waitingSince: by ? null : new Date(),
      activities: { create: { type: "CREATED", staffId: by?.staffId ?? null, body: message, data: { source, name, email, phone, product: product?.name ?? null } } },
    },
  });
}

/**
 * Saves what a person sent us through the store. It joins their open lead if there is one, so nobody answers the same person twice.
 * After a lead was won or lost, a new message starts a new lead.
 */
export async function receiveLead(tx: Transaction, input: NewLead): Promise<void> {
  const { source, name, email, phone, company, product, message, business } = input;
  const open = await findOpenLead(tx, input, business?.id);
  let lead = open;
  let activity = "new";
  if (open) {
    const data = { source, name, email, phone, product: product?.name ?? null };
    activity = String((await addActivity(tx, open.id, "MESSAGE", { body: message ?? null, data })).id);
    lead = await tx.lead.update({
      where: { id: open.id },
      data: {
        waitingSince: open.waitingSince ?? new Date(),
        // Fills gaps only. What staff corrected stays, and the message shows what was typed this time.
        email: open.email ?? email,
        phone: open.phone ?? phone,
        company: open.company ?? company ?? null,
        productId: open.productId ?? product?.id ?? null,
        ...(business && { organisationId: business.id, customerId: business.customerId }),
      },
    });
  }
  lead ??= await createLead(tx, input);
  await tellOwner(tx, lead, "staff.lead_message", activity);
}

/** Writes to the employee who looks after the lead, or to the team when nobody does. */
async function tellOwner(tx: Transaction, { publicId, assignedStaffId }: Lead, template: "staff.lead_message" | "staff.lead_reminder", key: string) {
  const message = { template, about: { lead: publicId }, key };
  const owner = assignedStaffId && (await tx.staffUser.findFirst({ where: { id: assignedStaffId, status: "ACTIVE" } }));
  if (owner) await notify(tx, { ...message, to: { email: owner.email } });
  else await notifyStaff(tx, message);
}

/** Marks a lead as won and links the accounts. The caller has locked it. */
export async function convertLead(tx: Transaction, lead: Lead, links: { customerId: bigint | null; organisationId: bigint | null }, staffId: bigint | null): Promise<void> {
  await tx.lead.update({
    where: { id: lead.id },
    data: { ...links, status: "CONVERTED", convertedAt: new Date(), lostReason: null, waitingSince: null, followUpAt: null, followUpNote: null, followUpRemindedAt: null },
  });
  await addActivity(tx, lead.id, "CONVERTED", { staffId, data: { from: lead.status } });
}

/** An approved application is a won lead. */
export async function convertApplicant(tx: Transaction, organisationId: bigint, staffId: bigint): Promise<void> {
  await tx.$queryRaw`SELECT id FROM leads WHERE organisation_id = ${organisationId} FOR UPDATE`;
  const leads = await tx.lead.findMany({ where: { organisationId, status: { notIn: CLOSED } } });
  for (const lead of leads) await convertLead(tx, lead, { customerId: lead.customerId, organisationId }, staffId);
}

/** Reminds employees of follow-ups that are due. The claim is one update, so two workers never remind twice. */
export async function sendFollowUpReminders(db: Database): Promise<number> {
  const now = new Date();
  const due = await db.lead.findMany({ where: { followUpAt: { lte: now }, followUpRemindedAt: null }, orderBy: { followUpAt: "asc" }, take: 200 });
  let sent = 0;
  for (const lead of due) {
    await db.$transaction(async (tx) => {
      const { count } = await tx.lead.updateMany({ where: { id: lead.id, followUpAt: lead.followUpAt, followUpRemindedAt: null }, data: { followUpRemindedAt: now } });
      if (!count) return;
      await tellOwner(tx, lead, "staff.lead_reminder", lead.followUpAt!.toISOString());
      sent++;
    });
  }
  return sent;
}
