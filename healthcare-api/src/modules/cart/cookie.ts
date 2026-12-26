import type { Response } from "express";
import { randomToken } from "../../lib/crypto.js";
import type { Services } from "../../lib/services.js";

const NINETY_DAYS_MS = 90 * 86_400_000;

export const cartCookie = (production: boolean) => `${production ? "__Host-" : ""}healtheasy_cart`;

export function setCartCookie(res: Response, { config }: Pick<Services, "config">): string {
  const token = randomToken();
  res.cookie(cartCookie(config.production), token, { path: "/", secure: config.production, sameSite: "lax", httpOnly: true, maxAge: NINETY_DAYS_MS });
  return token;
}

export const clearCartCookie = (res: Response, { config }: Pick<Services, "config">) =>
  res.clearCookie(cartCookie(config.production), { path: "/", secure: config.production, sameSite: "lax", httpOnly: true });
