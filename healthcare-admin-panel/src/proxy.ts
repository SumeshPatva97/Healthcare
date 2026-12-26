import { NextResponse, type NextRequest } from "next/server";

/** Only scripts carrying this response's one-time number may run, so injected scripts are blocked. */
export function contentSecurityPolicy(nonce: string, development: boolean, mediaOrigin = "", storeOrigin = "'none'"): string {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${development ? " 'unsafe-eval'" : ""}`,
    // Development tools add styles without the number.
    development ? "style-src 'self' 'unsafe-inline'" : `style-src 'self' 'nonce-${nonce}'`,
    `img-src 'self' data: ${mediaOrigin}`.trim(),
    "font-src 'self'",
    `connect-src 'self'${development ? " ws:" : ""}`,
    // The live preview of a page.
    `frame-src ${storeOrigin}`,
    "object-src 'none'",
    "base-uri 'none'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join("; ");
}

export function proxy(request: NextRequest) {
  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const policy = contentSecurityPolicy(nonce, process.env.NODE_ENV === "development", process.env.MEDIA_ORIGIN, process.env.STORE_ORIGIN);
  const headers = new Headers(request.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", policy);
  const response = NextResponse.next({ request: { headers } });
  response.headers.set("Content-Security-Policy", policy);
  return response;
}

export const config = { matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"] };
