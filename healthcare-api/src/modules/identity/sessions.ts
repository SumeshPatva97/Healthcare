import type { Response } from "express";
import { randomToken, sha256, type Keys } from "../../lib/crypto.js";
import type { Services, Transaction } from "../../lib/services.js";
import type { RequestMeta } from "../audit/audit.js";
import { REALMS, tables, type Realm } from "./realm.js";

const SEEN_EVERY_MS = 60_000;

/** Browsers accept the __Host- prefix only over HTTPS, so local development uses plain names. */
export const cookieNames = (realm: Realm, production: boolean) => {
  const prefix = production ? "__Host-" : "";
  return { session: `${prefix}healtheasy_${realm}`, csrf: `${prefix}healtheasy_${realm}_csrf` };
};

export const csrfToken = (keys: Keys, sessionToken: string) => keys.sign("csrf", sessionToken);

export type NewSession = { ownerId: bigint; twoFactorAt: Date | null; meta: RequestMeta };

export async function createSession(tx: Transaction, realm: Realm, { ownerId, twoFactorAt, meta }: NewSession): Promise<string> {
  const token = randomToken();
  await tables(tx, realm).sessions.create({
    data: {
      ownerId,
      twoFactorAt,
      tokenHash: sha256(token),
      ip: meta.ip,
      userAgent: meta.userAgent,
      expiresAt: new Date(Date.now() + REALMS[realm].maxMs),
    },
  });
  return token;
}

export async function findSession(db: Transaction, realm: Realm, token: string) {
  const { sessions } = tables(db, realm);
  const session = await sessions.findUnique({ where: { tokenHash: sha256(token) } });
  const now = Date.now();
  if (!session || session.revokedAt || session.expiresAt.getTime() <= now) return null;
  const idle = now - session.lastSeenAt.getTime();
  if (idle > REALMS[realm].idleMs) return null;
  if (idle > SEEN_EVERY_MS) await sessions.update({ where: { id: session.id }, data: { lastSeenAt: new Date(now) } });
  return session;
}

export const revokeSession = (tx: Transaction, realm: Realm, id: bigint) =>
  tables(tx, realm).sessions.updateMany({ where: { id, revokedAt: null }, data: { revokedAt: new Date() } });

export const revokeAllSessions = (tx: Transaction, realm: Realm, ownerId: bigint, exceptId?: bigint) =>
  tables(tx, realm).sessions.updateMany({
    where: { ownerId, revokedAt: null, ...(exceptId !== undefined && { id: { not: exceptId } }) },
    data: { revokedAt: new Date() },
  });

export function setSessionCookies(res: Response, { config, keys }: Services, realm: Realm, token: string): void {
  const names = cookieNames(realm, config.production);
  const options = { path: "/", secure: config.production, sameSite: "lax", maxAge: REALMS[realm].maxMs } as const;
  res.cookie(names.session, token, { ...options, httpOnly: true });
  // Readable by the page on purpose: it must be sent back as a header to prove the request came from our site.
  res.cookie(names.csrf, csrfToken(keys, token), { ...options, httpOnly: false });
}

export function clearSessionCookies(res: Response, { config }: Services, realm: Realm): void {
  const names = cookieNames(realm, config.production);
  for (const name of [names.session, names.csrf]) res.clearCookie(name, { path: "/", secure: config.production, sameSite: "lax" });
}

export function readCookie(header: string | undefined, name: string): string | null {
  for (const part of header?.split(";") ?? []) {
    const split = part.indexOf("=");
    if (part.slice(0, split).trim() === name) return part.slice(split + 1).trim() || null;
  }
  return null;
}
