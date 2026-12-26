import { NextResponse, type NextRequest } from "next/server";
import { COME_BACK, COME_BACK_SECONDS, RETURN_PAGE } from "./app/account/wishlist/come-back";

/** Only scripts carrying this response's one-time number may run, so injected scripts are blocked. */
export function contentSecurityPolicy(nonce: string, development: boolean, mediaOrigin = "", framedBy = "'none'"): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // Development tools add styles without the number.
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    // Pictures inside a 3D model are unpacked in the browser, which gives them a blob: address.
    `img-src 'self' data: blob: ${mediaOrigin}`.trim(),
    "font-src 'self'",
    `connect-src 'self' blob:${development ? " ws:" : ""}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    `frame-ancestors ${framedBy}`,
  ].join("; ");
}

const LOGIN_COOKIE = /^(?:__Host-)?healtheasy_customer$/;

/** The page to open after login: named by a link to the login page, or an account page opened from an email while logged out. */
export function pageAfterLogin({ pathname, searchParams }: URL, cookieNames: string[]): string | null {
  const loggedIn = cookieNames.some((name) => LOGIN_COOKIE.test(name));
  const page = pathname === "/login" ? searchParams.get("next") : pathname.startsWith("/account/") && !loggedIn ? pathname : null;
  return page && RETURN_PAGE.test(page) ? page : null;
}

export function proxy(request: NextRequest) {
  const next = request.method === "GET" ? pageAfterLogin(request.nextUrl, request.cookies.getAll().map(({ name }) => name)) : null;
  if (next) {
    const login = NextResponse.redirect(new URL("/login", request.url));
    login.cookies.set(COME_BACK, next, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", maxAge: COME_BACK_SECONDS });
    return login;
  }
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  // The admin panel shows the preview beside its editor. No other page may be framed.
  const framedBy = request.nextUrl.pathname === "/preview" ? process.env.ADMIN_ORIGIN : undefined;
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development", process.env.MEDIA_ORIGIN, framedBy);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
