import { randomUUID } from "node:crypto";
import { dateTime, email, idParams, phone, publicId, text } from "../../http/fields.js";
import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { BusinessType, DocumentKind, MemberRole, OrganisationStatus, type Organisation, type OrganisationDocument, type Prisma } from "../../generated/prisma/client.js";
import { AppError } from "../../lib/errors.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { diff, writeAudit } from "../audit/audit.js";
import { checkDocument, storeDocument } from "../documents/upload.js";
import { customerActor, isDuplicate, lockCustomer } from "../customers/helpers.js";
import type { CustomerPrincipal } from "../customers/principal.js";
import { receiveLead } from "../leads/leads.js";
import { isValidGstin } from "./gstin.js";

const MAX_DOCUMENTS = 10;
const MAX_INVITATIONS = 100;
const INVITATION_MS = 30 * 24 * 60 * 60_000;
const EDITABLE: OrganisationStatus[] = ["SUBMITTED", "INFO_REQUESTED", "REJECTED"];
const RESUBMITTABLE: OrganisationStatus[] = ["INFO_REQUESTED", "REJECTED"];

const applicationInput = z.object({
  legalName: text(200),
  gstin: z.string().trim().toUpperCase().refine(isValidGstin, "Check the GSTIN. It has 15 characters and one of them does not match."),
  businessType: z.enum(BusinessType, "Choose a business type."),
  contactName: text(120),
  contactPhone: phone,
});

const documentView = z.object({ id: publicId, kind: z.enum(DocumentKind), fileName: z.string(), sizeBytes: z.number(), createdAt: dateTime }).openapi("BusinessDocument");

const applicationView = z
  .object({
    id: publicId,
    legalName: z.string(),
    gstin: z.string(),
    businessType: z.enum(BusinessType),
    contactName: z.string(),
    contactPhone: z.string(),
    status: z.enum(OrganisationStatus),
    role: z.enum(MemberRole),
    submittedAt: dateTime,
    /** The latest message from staff to the applicant. */
    note: z.string().nullable(),
    /** Shown to the owner only. */
    documents: z.array(documentView),
  })
  .openapi("BusinessApplication");

const memberView = z.object({ id: publicId, name: z.string(), email: z.string(), role: z.enum(MemberRole), joinedAt: dateTime }).openapi("BusinessMember");
const invitationView = z.object({ id: publicId, legalName: z.string(), invitedAt: dateTime }).openapi("BusinessInvitation");
const sentInvitationView = z.object({ id: publicId, email: z.string(), invitedAt: dateTime, expiresAt: dateTime }).openapi("SentInvitation");
const memberParams = z.object({ id: publicId, memberId: publicId });
const documentParams = z.object({ id: publicId, documentId: publicId });
const invitationParams = z.object({ id: publicId, invitationId: publicId });

const showDocument = (row: OrganisationDocument) => ({
  id: row.publicId,
  kind: row.kind,
  fileName: row.fileName,
  sizeBytes: row.sizeBytes,
  createdAt: row.createdAt.toISOString(),
});

const withDetails = {
  organisation: { include: { documents: { orderBy: { id: "asc" } }, reviews: { orderBy: { id: "desc" }, take: 1 } } },
} satisfies Prisma.OrganisationMemberInclude;

function showApplication({ role, organisation }: Prisma.OrganisationMemberGetPayload<{ include: typeof withDetails }>) {
  const { publicId: id, submittedAt, documents, reviews, ...rest } = organisation;
  return {
    ...rest,
    id,
    role,
    submittedAt: submittedAt.toISOString(),
    // Once sent again, the earlier message no longer applies.
    note: role === "OWNER" && organisation.status !== "SUBMITTED" ? (reviews[0]?.note ?? null) : null,
    documents: role === "OWNER" ? documents.map(showDocument) : [],
  };
}

const lockOrganisation = (tx: Transaction, id: bigint) => tx.$queryRaw`SELECT id FROM organisations WHERE id = ${id} FOR UPDATE`;

// Every invited address is noted here, with or without an account behind it. The owner sees these notes, so the
// list never shows who has an account. When there is one, the membership has the same public ID as the note.
const INVITATION = "business-invitation";
const noteKey = (id: string, organisationId: bigint) => `${id}:${organisationId}`;
const openNotes = (ownerId: bigint, organisationId: bigint) =>
  ({ ownerId, purpose: INVITATION, usedAt: null, expiresAt: { gt: new Date() }, tokenHash: { endsWith: `:${organisationId}` } }) satisfies Prisma.VerificationTokenWhereInput;

/** Returns false when the invitation was already closed. */
async function closeNote(tx: Transaction, id: string, organisationId: bigint): Promise<boolean> {
  const closed = await tx.verificationToken.updateMany({ where: { tokenHash: noteKey(id, organisationId), purpose: INVITATION, usedAt: null }, data: { usedAt: new Date() } });
  return closed.count === 1;
}

/** Invitations the invited person can still accept. */
/** Every application is also a lead, so it gets the same notes and reminders. */
const receiveApplication = (tx: Transaction, customer: CustomerPrincipal, { id, assignedStaffId, contactName, contactPhone, legalName }: Organisation) =>
  receiveLead(tx, { source: "BUSINESS_APPLICATION", name: contactName, email: customer.email, phone: contactPhone, company: legalName, business: { id, customerId: customer.id, assignedStaffId } });

const openInvitation = () => ({ status: "INVITED", createdAt: { gt: new Date(Date.now() - INVITATION_MS) }, organisation: { status: "APPROVED" } }) satisfies Prisma.OrganisationMemberWhereInput;

/** A person buys for one business at a time, so their prices are never ambiguous. */
async function assertNoOtherBusiness(tx: Transaction, customerId: bigint, exceptId?: bigint): Promise<void> {
  const other = await tx.organisationMember.findFirst({
    where: {
      customerId,
      status: "ACTIVE",
      organisation: { status: { not: "REJECTED" }, ...(exceptId !== undefined && { id: { not: exceptId } }) },
    },
  });
  if (other) throw new AppError("CONFLICT", "Your account already belongs to a business or has an application in review.");
}

export function businessApplicationRoutes(services: Services): RouteDefinition[] {
  const { db } = services;

  /** Someone else's application gives the same answer as one that does not exist. */
  async function ownMembership(tx: Transaction, customer: CustomerPrincipal, id: string, role?: MemberRole) {
    const membership = await tx.organisationMember.findFirst({
      where: { customerId: customer.id, status: "ACTIVE", organisation: { publicId: id }, ...(role && { role }) },
      include: withDetails,
    });
    if (!membership) throw new AppError("NOT_FOUND", "We could not find that business.");
    return membership;
  }

  type Business = { id: bigint; publicId: string; legalName: string };

  /** Notes the address and returns the invitation's ID, or null for someone who already buys for the business. */
  const noteInvitation = (owner: CustomerPrincipal, { id: organisationId }: Business, address: string) =>
    db.$transaction(async (tx) => {
      await lockOrganisation(tx, organisationId);
      if (await tx.organisationMember.findFirst({ where: { organisationId, status: "ACTIVE", customer: { email: address } } })) return null;
      const open = await tx.verificationToken.findMany({ where: openNotes(owner.id, organisationId) });
      const earlier = open.find(({ target }) => target === address);
      if (earlier) return earlier.tokenHash.split(":")[0]!;
      if (open.length >= MAX_INVITATIONS) throw new AppError("CONFLICT", `Up to ${MAX_INVITATIONS} invitations can be open. Cancel one first.`);
      const id = randomUUID();
      await tx.verificationToken.create({
        data: { ownerId: owner.id, purpose: INVITATION, target: address, tokenHash: noteKey(id, organisationId), expiresAt: new Date(Date.now() + INVITATION_MS) },
      });
      return id;
    });

  async function invite(owner: CustomerPrincipal, organisation: Business, address: string, id: string, meta: Parameters<typeof writeAudit>[1]) {
    const invitee = await db.customer.findFirst({ where: { email: address, status: "ACTIVE", emailVerifiedAt: { not: null } } });
    if (!invitee) return;
    const pair = { organisationId: organisation.id, customerId: invitee.id };
    try {
      const added = await db.$transaction(async (tx) => {
        await lockCustomer(tx, invitee.id);
        await lockOrganisation(tx, organisation.id);
        // The owner may have cancelled already.
        if (!(await tx.verificationToken.count({ where: { tokenHash: noteKey(id, organisation.id), purpose: INVITATION, usedAt: null } }))) return false;
        const earlier = await tx.organisationMember.findUnique({ where: { organisationId_customerId: pair } });
        if (earlier?.status === "ACTIVE" || earlier?.publicId === id) return false;
        // An invitation that has expired makes room for the new one.
        if (earlier) await tx.organisationMember.delete({ where: { id: earlier.id } });
        const member = await tx.organisationMember.create({ data: { ...pair, publicId: id, role: "BUYER", status: "INVITED" } });
        await writeAudit(tx, meta, {
          actor: customerActor(owner),
          action: "organisation.member_invited",
          entity: { type: "organisation", id: organisation.publicId },
          changes: { member: member.publicId },
        });
        return true;
      });
      if (!added) return;
    } catch (error) {
      // This invitation went to an earlier owner of the address.
      if (isDuplicate(error)) return;
      throw error;
    }
    await services.messenger.email({
      to: invitee.email,
      subject: `${organisation.legalName} invited you on Healtheasy`,
      text: `${organisation.legalName} has invited you to buy for them on Healtheasy.\n\nLog in and open this page to accept or decline within 30 days:\n${services.config.storefrontOrigin}/account/business`,
    });
  }

  return [
    defineRoute({
      method: "get",
      path: "/v1/store/business-applications",
      summary: "The customer's business and applications",
      access: { kind: "customer" },
      responses: { 200: { description: "Newest first", schema: z.object({ data: z.array(applicationView) }) } },
      async handler({ customer }) {
        const rows = await db.organisationMember.findMany({ where: { customerId: customer.id, status: "ACTIVE" }, include: withDetails, orderBy: { id: "desc" } });
        return { data: rows.map(showApplication) };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/business-applications",
      summary: "Apply for a business account",
      access: { kind: "customer" },
      rateLimit: { limit: 20, windowSeconds: 3600 },
      body: applicationInput,
      responses: { 201: { description: "The application", schema: applicationView } },
      handler: ({ customer, body, meta }) =>
        busyTransaction(db, async (tx) => {
          await lockCustomer(tx, customer.id);
          await assertNoOtherBusiness(tx, customer.id);
          const organisation = await tx.organisation.create({
            data: { ...body, members: { create: { customerId: customer.id, role: "OWNER", status: "ACTIVE" } } },
          });
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.applied",
            entity: { type: "organisation", id: organisation.publicId },
            changes: { gstin: body.gstin, businessType: body.businessType },
          });
          await receiveApplication(tx, customer, organisation);
          return showApplication(await ownMembership(tx, customer, organisation.publicId));
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/business-applications/{id}/resubmit",
      summary: "Correct an application and send it again",
      access: { kind: "customer" },
      params: idParams,
      body: applicationInput,
      responses: { 200: { description: "The application", schema: applicationView } },
      handler: ({ customer, params, body, meta }) =>
        busyTransaction(db, async (tx) => {
          await lockCustomer(tx, customer.id);
          const { organisation } = await ownMembership(tx, customer, params.id, "OWNER");
          await assertNoOtherBusiness(tx, customer.id, organisation.id);
          const { legalName, gstin, businessType, contactName, contactPhone } = organisation;
          const sent = await tx.organisation.updateMany({
            where: { id: organisation.id, status: { in: RESUBMITTABLE } },
            data: { ...body, status: "SUBMITTED", submittedAt: new Date() },
          });
          if (sent.count !== 1) throw new AppError("CONFLICT", "This application cannot be changed now.");
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.resubmitted",
            entity: { type: "organisation", id: organisation.publicId },
            changes: diff({ legalName, gstin, businessType, contactName, contactPhone }, body) ?? {},
          });
          await receiveApplication(tx, customer, { ...organisation, ...body });
          return showApplication(await ownMembership(tx, customer, params.id));
        }),
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/business-applications/{id}/documents",
      summary: "Add a PDF, JPEG or PNG document, up to 5 MB",
      access: { kind: "customer" },
      rateLimit: { limit: 40, windowSeconds: 3600 },
      rawBodyLimit: "5mb",
      params: idParams,
      query: z.object({ kind: z.enum(DocumentKind, "Choose what this document is."), fileName: text(150) }),
      responses: { 201: { description: "The saved document", schema: documentView } },
      async handler({ customer, params, query, meta, req }) {
        const file = checkDocument(req.body, query.fileName);
        const { organisation } = await ownMembership(db, customer, params.id, "OWNER");

        const assertOpen = (status: OrganisationStatus, count: number) => {
          if (!EDITABLE.includes(status)) throw new AppError("CONFLICT", "Documents cannot be added to this application now.");
          if (count >= MAX_DOCUMENTS) throw new AppError("CONFLICT", `An application can hold up to ${MAX_DOCUMENTS} documents.`);
        };
        assertOpen(organisation.status, organisation.documents.length);

        // The file is saved first, so a record never points to a missing file.
        const stored = await storeDocument(services, file);
        return db.$transaction(async (tx) => {
          await lockOrganisation(tx, organisation.id);
          const current = await tx.organisation.findUniqueOrThrow({ where: { id: organisation.id }, include: { documents: { select: { id: true } } } });
          assertOpen(current.status, current.documents.length);
          const document = await tx.organisationDocument.create({
            data: {
              organisationId: organisation.id,
              kind: query.kind,
              ...stored,
            },
          });
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.document_added",
            entity: { type: "organisation", id: organisation.publicId },
            changes: { document: document.publicId, kind: query.kind },
          });
          return showDocument(document);
        });
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/business-applications/{id}/documents/{documentId}",
      summary: "Delete a document while the application can still be changed",
      access: { kind: "customer" },
      params: documentParams,
      responses: { 204: { description: "Deleted. It can no longer be opened by anyone." } },
      async handler({ customer, params, meta }) {
        const { organisationId } = await ownMembership(db, customer, params.id, "OWNER");
        const storageKey = await db.$transaction(async (tx) => {
          await lockOrganisation(tx, organisationId);
          const { status, documents } = await tx.organisation.findUniqueOrThrow({
            where: { id: organisationId },
            include: { documents: { where: { publicId: params.documentId } } },
          });
          const document = documents[0];
          if (!document) throw new AppError("NOT_FOUND", "We could not find this document.");
          if (!EDITABLE.includes(status)) throw new AppError("CONFLICT", "Documents of this business cannot be deleted now.");
          await tx.organisationDocument.delete({ where: { id: document.id } });
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.document_deleted",
            entity: { type: "organisation", id: params.id },
            changes: { document: document.publicId, kind: document.kind },
          });
          return document.storageKey;
        });
        services.background(() => services.documents.delete(storageKey));
      },
    }),

    defineRoute({
      method: "get",
      path: "/v1/store/business-applications/{id}/members",
      summary: "People who buy for the business",
      access: { kind: "customer" },
      params: idParams,
      // Pending invitations are left out, because an entry here would reveal that the email has an account.
      responses: { 200: { description: "People who have joined", schema: z.object({ data: z.array(memberView) }) } },
      async handler({ customer, params }) {
        const { organisationId } = await ownMembership(db, customer, params.id, "OWNER");
        const rows = await db.organisationMember.findMany({ where: { organisationId, status: "ACTIVE" }, include: { customer: true }, orderBy: { id: "asc" } });
        return {
          data: rows.map((row) => ({ id: row.publicId, name: row.customer.name, email: row.customer.email, role: row.role, joinedAt: row.createdAt.toISOString() })),
        };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/business-applications/{id}/members",
      summary: "Invite someone to buy for the business",
      access: { kind: "customer" },
      rateLimit: { limit: 20, windowSeconds: 3600 },
      params: idParams,
      body: z.object({ email }),
      responses: { 202: { description: "The same answer whether or not the email has an account" } },
      async handler({ customer, params, body, meta }) {
        const { organisation } = await ownMembership(db, customer, params.id, "OWNER");
        if (organisation.status !== "APPROVED") throw new AppError("CONFLICT", "You can invite people once the business is approved.");
        const id = await noteInvitation(customer, organisation, body.email);
        if (id) services.background(() => invite(customer, organisation, body.email, id, meta));
      },
    }),
    defineRoute({
      method: "get",
      path: "/v1/store/business-applications/{id}/invitations",
      summary: "Addresses the owner has invited",
      access: { kind: "customer" },
      params: idParams,
      responses: { 200: { description: "Every invited address, whether or not it has an account", schema: z.object({ data: z.array(sentInvitationView) }) } },
      async handler({ customer, params }) {
        const { organisationId } = await ownMembership(db, customer, params.id, "OWNER");
        const rows = await db.verificationToken.findMany({ where: openNotes(customer.id, organisationId), orderBy: { id: "desc" } });
        return {
          data: rows.map((row) => ({ id: row.tokenHash.split(":")[0]!, email: row.target ?? "", invitedAt: row.createdAt.toISOString(), expiresAt: row.expiresAt.toISOString() })),
        };
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/business-applications/{id}/invitations/{invitationId}",
      summary: "Cancel an invitation that has not been accepted",
      access: { kind: "customer" },
      params: invitationParams,
      responses: { 204: { description: "Cancelled. The same answer whether or not the address has an account." } },
      async handler({ customer, params, meta }) {
        const { organisationId } = await ownMembership(db, customer, params.id, "OWNER");
        await db.$transaction(async (tx) => {
          await lockOrganisation(tx, organisationId);
          if (!(await closeNote(tx, params.invitationId, organisationId))) throw new AppError("NOT_FOUND", "This invitation is no longer open.");
          await tx.organisationMember.deleteMany({ where: { publicId: params.invitationId, organisationId, status: "INVITED" } });
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.invitation_cancelled",
            entity: { type: "organisation", id: params.id },
            changes: { member: params.invitationId },
          });
        });
      },
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/business-applications/{id}/members/{memberId}",
      summary: "Remove a buyer, or leave the business",
      access: { kind: "customer" },
      params: memberParams,
      responses: { 204: { description: "Removed. Wholesale prices stop at once." } },
      handler: ({ customer, params, meta }) =>
        db.$transaction(async (tx) => {
          const own = await ownMembership(tx, customer, params.id);
          const member = await tx.organisationMember.findFirst({ where: { publicId: params.memberId, organisationId: own.organisationId, status: "ACTIVE" } });
          if (!member || (own.role !== "OWNER" && member.id !== own.id)) throw new AppError("NOT_FOUND", "We could not find that person.");
          if (member.role === "OWNER") throw new AppError("CONFLICT", "The owner cannot be removed.");
          await tx.organisationMember.delete({ where: { id: member.id } });
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.member_removed",
            entity: { type: "organisation", id: own.organisation.publicId },
            changes: { member: member.publicId },
          });
        }),
    }),

    defineRoute({
      method: "get",
      path: "/v1/store/account/business-invitations",
      summary: "Businesses that have invited the customer",
      access: { kind: "customer" },
      responses: { 200: { description: "Open invitations", schema: z.object({ data: z.array(invitationView) }) } },
      async handler({ customer }) {
        const rows = await db.organisationMember.findMany({
          where: { customerId: customer.id, ...openInvitation() },
          include: { organisation: true },
          orderBy: { id: "desc" },
        });
        return { data: rows.map((row) => ({ id: row.publicId, legalName: row.organisation.legalName, invitedAt: row.createdAt.toISOString() })) };
      },
    }),
    defineRoute({
      method: "post",
      path: "/v1/store/account/business-invitations/{id}/accept",
      summary: "Accept an invitation",
      access: { kind: "customer" },
      params: idParams,
      responses: { 204: { description: "Joined the business" } },
      handler: ({ customer, params, meta }) =>
        db.$transaction(async (tx) => {
          await lockCustomer(tx, customer.id);
          const invitation = await tx.organisationMember.findFirst({
            where: { publicId: params.id, customerId: customer.id, ...openInvitation() },
            include: { organisation: true },
          });
          if (!invitation) throw new AppError("NOT_FOUND", "This invitation is no longer open.");
          await assertNoOtherBusiness(tx, customer.id);
          await lockOrganisation(tx, invitation.organisationId);
          // The owner may have cancelled a moment ago.
          const joined = await tx.organisationMember.updateMany({ where: { id: invitation.id, status: "INVITED" }, data: { status: "ACTIVE" } });
          if (joined.count !== 1) throw new AppError("NOT_FOUND", "This invitation is no longer open.");
          await closeNote(tx, invitation.publicId, invitation.organisationId);
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.member_joined",
            entity: { type: "organisation", id: invitation.organisation.publicId },
            changes: { member: invitation.publicId },
          });
        }),
    }),
    defineRoute({
      method: "delete",
      path: "/v1/store/account/business-invitations/{id}",
      summary: "Decline an invitation",
      access: { kind: "customer" },
      params: idParams,
      responses: { 204: { description: "Declined" } },
      handler: ({ customer, params, meta }) =>
        db.$transaction(async (tx) => {
          const invitation = await tx.organisationMember.findFirst({ where: { publicId: params.id, customerId: customer.id, status: "INVITED" }, include: { organisation: true } });
          const closed = new AppError("NOT_FOUND", "This invitation is no longer open.");
          if (!invitation) throw closed;
          const declined = await tx.organisationMember.deleteMany({ where: { id: invitation.id, status: "INVITED" } });
          if (declined.count !== 1) throw closed;
          await writeAudit(tx, meta, {
            actor: customerActor(customer),
            action: "organisation.invitation_declined",
            entity: { type: "organisation", id: invitation.organisation.publicId },
            changes: { member: invitation.publicId },
          });
        }),
    }),
  ];
}
