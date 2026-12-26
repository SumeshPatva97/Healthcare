import "server-only";
import { cookies, headers } from "next/headers";
import { notFound, redirect } from "next/navigation";
import createClient, { type Middleware } from "openapi-fetch";
import type { paths } from "./schema";
import { parseSetCookie } from "./set-cookie";

// The browser talks only to this website. This file passes its login on to the API and brings new cookies back.

const CSRF_COOKIE = /^(?:__Host-)?healtheasy_customer_csrf$/;
export const OWN_COOKIE = /^(?:__Host-)?healtheasy_(?:cart|customer|customer_csrf)$/;

/** The load balancer adds the visitor's address at the end. Earlier entries can be invented by the visitor. */
export const clientIp = (forwardedFor: string | null) => forwardedFor?.split(",").at(-1)?.trim() ?? "";

export async function apiHeaders(): Promise<Record<string, string>> {
  const [jar, incoming] = await Promise.all([cookies(), headers()]);
  const own = jar.getAll().filter(({ name }) => OWN_COOKIE.test(name));
  return {
    Cookie: own.map(({ name, value }) => `${name}=${value}`).join("; "),
    "X-CSRF-Token": own.find(({ name }) => CSRF_COOKIE.test(name))?.value ?? "",
    "X-Internal-Key": process.env.INTERNAL_API_KEY ?? "",
    "X-Client-IP": clientIp(incoming.get("x-forwarded-for")),
    "X-Client-User-Agent": incoming.get("user-agent") ?? "",
  };
}

const passLogin: Middleware = {
  async onRequest({ request }) {
    for (const [name, value] of Object.entries(await apiHeaders())) request.headers.set(name, value);
    return request;
  },
  async onResponse({ response }) {
    const changes = response.headers.getSetCookie().map(parseSetCookie).filter((cookie) => cookie !== null);
    if (!changes.length) return;
    const jar = await cookies();
    for (const { name, value, options } of changes) jar.set(name, value, options);
  },
};

export const API_URL = process.env.API_URL ?? "http://localhost:4000";

export const api = createClient<paths>({ baseUrl: API_URL, cache: "no-store" });
api.use(passLogin);

type ApiResult<T> = { data?: T; response: Response };

/** For pages: returns the data, or sends the visitor to the right place. Returns null when they lack permission. */
export async function load<T>(request: Promise<ApiResult<T>>): Promise<T | null> {
  const { data, response } = await request;
  if (response.status === 401) redirect("/login");
  if (response.status === 404 || response.status === 400) notFound();
  if (response.status === 403) return null;
  if (data === undefined) throw new Error(`The API answered with status ${response.status}`);
  return data;
}
