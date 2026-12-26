import { describe, expect, it } from "vitest";
import { createKeys } from "../../src/lib/crypto.js";
import { detectDocumentType } from "../../src/lib/document-store.js";
import { hashPassword, verifyPassword } from "../../src/lib/password.js";
import { createMemoryRateLimiter } from "../../src/lib/rate-limit.js";
import { matchTotp, newTotpSecret, toBase32, totpCode, totpUri } from "../../src/lib/totp.js";
import { ALL_PERMISSIONS, defaultPermissions, SUPERADMIN_ONLY } from "../../src/modules/access/catalogue.js";
import { maskChanges } from "../../src/modules/audit/audit.js";
import { blockFor } from "../../src/modules/identity/throttle.js";

describe("TOTP", () => {
  const secret = toBase32(Buffer.from("12345678901234567890"));

  // Test values from RFC 6238, appendix B, shortened to six digits.
  it.each([
    [59, "287082"],
    [1111111109, "081804"],
    [1111111111, "050471"],
    [1234567890, "005924"],
    [2000000000, "279037"],
    [20000000000, "353130"],
  ])("matches the standard at %i seconds", (seconds, code) => {
    expect(totpCode(secret, Math.floor(seconds / 30))).toBe(code);
  });

  it("allows one step of clock difference and no more", () => {
    const now = 1_111_111_111_000;
    const step = Math.floor(now / 30_000);
    expect(matchTotp(secret, totpCode(secret, step - 1), now)).toBe(step - 1);
    expect(matchTotp(secret, totpCode(secret, step + 1), now)).toBe(step + 1);
    expect(matchTotp(secret, totpCode(secret, step - 2), now)).toBeNull();
  });

  it("creates a link that authenticator apps can read", () => {
    const uri = new URL(totpUri(newTotpSecret(), "a+b@example.com", "Healtheasy Admin"));
    expect(uri.searchParams.get("secret")).toMatch(/^[A-Z2-7]{32}$/);
    expect(decodeURIComponent(uri.pathname)).toContain("Healtheasy Admin:a+b@example.com");
  });
});

describe("encryption and signing", () => {
  const keys = createKeys({ signingKey: "a".repeat(64), encryptionKey: "b".repeat(64) });

  it("decrypts only for the same owner and detects changes", () => {
    const encrypted = keys.encrypt("SECRET", "totp:staff:1");
    expect(encrypted).not.toContain("SECRET");
    expect(keys.decrypt(encrypted, "totp:staff:1")).toBe("SECRET");
    expect(() => keys.decrypt(encrypted, "totp:staff:2")).toThrow();
    const parts = encrypted.split(".");
    expect(() => keys.decrypt([...parts.slice(0, 3), "AAAAAAAA"].join("."), "totp:staff:1")).toThrow();
  });

  it("does not accept a signature made for another purpose", () => {
    expect(keys.sign("csrf", "x")).not.toBe(keys.sign("document-link", "x"));
  });
});

describe("passwords", () => {
  it("uses Argon2id and accepts only the right password", async () => {
    const stored = await hashPassword("correct horse battery");
    expect(stored).toMatch(/^\$argon2id\$/);
    expect(await verifyPassword(stored, "correct horse battery")).toBe(true);
    expect(await verifyPassword(stored, "wrong")).toBe(false);
  });

  it("never accepts a password for a missing account", async () => {
    expect(await verifyPassword(null, "no account uses this value")).toBe(false);
  });
});

describe("limits", () => {
  it("waits longer after each mistake", () => {
    expect([1, 4, 5, 6, 7, 50].map((n) => blockFor(n) / 60_000)).toEqual([0, 0, 1, 5, 15, 15]);
  });

  it("starts a new window after the old one ends", async () => {
    let now = 0;
    const limiter = createMemoryRateLimiter(() => now);
    expect([await limiter.allow("a", 1, 10), await limiter.allow("a", 1, 10), await limiter.allow("b", 1, 10)]).toEqual([true, false, true]);
    now = 10_000;
    expect(await limiter.allow("a", 1, 10)).toBe(true);
  });
});

describe("audit masking", () => {
  it("removes secrets and masks personal details at any depth", () => {
    const masked = maskChanges({
      email: { from: "person@example.com", to: null },
      phone: "+919876543210",
      password: "p",
      nested: { recoveryCode: "abc", address: { line1: "12 Long Street" } },
      status: { from: "ACTIVE", to: "DISABLED" },
    });
    expect(masked).toEqual({
      email: { from: "p***@example.com", to: null },
      phone: "***210",
      password: "[removed]",
      nested: { recoveryCode: "[removed]", address: { line1: "***eet" } },
      status: { from: "ACTIVE", to: "DISABLED" },
    });
  });
});

describe("document types", () => {
  it("reads the type from the content", () => {
    expect(detectDocumentType(Buffer.from("%PDF-1.7"))).toBe("application/pdf");
    expect(detectDocumentType(Buffer.from("<script>alert(1)</script>"))).toBeNull();
    expect(detectDocumentType(Buffer.alloc(0))).toBeNull();
  });
});

describe("permission catalogue", () => {
  it("gives the Superadmin everything and keeps protected permissions from everyone else", () => {
    for (const role of ["admin", "manager", "staff"] as const) {
      const permissions = defaultPermissions(role);
      expect(permissions.filter((key) => !ALL_PERMISSIONS.includes(key))).toEqual([]);
      expect(permissions.filter((key) => SUPERADMIN_ONLY.has(key))).toEqual([]);
    }
    expect(SUPERADMIN_ONLY).toContain("roles:update");
    expect(SUPERADMIN_ONLY).toContain("two_factor:update");
  });
});
