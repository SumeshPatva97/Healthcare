export type ParsedCookie = {
  name: string;
  value: string;
  options: { path: string; httpOnly: boolean; secure: boolean; sameSite: "lax"; maxAge: number };
};

/** Reads one Set-Cookie header from our own API. A cookie being removed has a maximum age of zero. */
export function parseSetCookie(header: string): ParsedCookie | null {
  const [pair = "", ...rest] = header.split(";").map((part) => part.trim());
  const split = pair.indexOf("=");
  if (split < 1) return null;
  const attributes = new Map(rest.map((part) => {
    const [key = "", value = ""] = part.split("=");
    return [key.toLowerCase(), value] as const;
  }));
  const value = pair.slice(split + 1);
  return {
    name: pair.slice(0, split),
    value,
    options: {
      path: "/",
      httpOnly: attributes.has("httponly"),
      secure: attributes.has("secure"),
      sameSite: "lax",
      maxAge: value ? Number(attributes.get("max-age") ?? 0) : 0,
    },
  };
}

/** The load balancer adds the visitor address at the end. Earlier entries can be invented by the visitor. */
export const clientIp = (forwardedFor: string | null) => forwardedFor?.split(",").at(-1)?.trim() ?? "";
