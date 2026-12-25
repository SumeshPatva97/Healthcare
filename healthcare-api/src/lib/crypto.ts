import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";

/** 256 random bits, safe to place in a cookie or a link. */
export const randomToken = () => randomBytes(32).toString("base64url");
export const randomDigits = (length: number) => String(randomInt(0, 10 ** length)).padStart(length, "0");

/** For long random tokens. Short codes need `Keys.sign`, because they can be guessed from a plain hash. */
export const sha256 = (value: string | Buffer) => createHash("sha256").update(value).digest("hex");

export function safeEqual(a: string, b: string): boolean {
  const [left, right] = [Buffer.from(sha256(a)), Buffer.from(sha256(b))];
  return timingSafeEqual(left, right);
}

export type Keys = ReturnType<typeof createKeys>;

export function createKeys({ signingKey, encryptionKey }: { signingKey: string; encryptionKey: string }) {
  const encryption = Buffer.from(encryptionKey, "hex");

  return {
    /** `purpose` keeps a value signed for one use from being accepted for another. */
    sign: (purpose: string, value: string) => createHmac("sha256", signingKey).update(`${purpose}\n${value}`).digest("hex"),

    /** `context` ties the result to its owner, so an encrypted value cannot be moved to another row. */
    encrypt(value: string, context: string): string {
      const iv = randomBytes(12);
      const cipher = createCipheriv("aes-256-gcm", encryption, iv).setAAD(Buffer.from(context));
      const data = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
      return ["v1", ...[iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url"))].join(".");
    },

    decrypt(value: string, context: string): string {
      const [version, iv, tag, data] = value.split(".");
      if (version !== "v1" || !iv || !tag || !data) throw new Error("Unknown encrypted value format");
      const decipher = createDecipheriv("aes-256-gcm", encryption, Buffer.from(iv, "base64url"), { authTagLength: 16 });
      decipher.setAAD(Buffer.from(context)).setAuthTag(Buffer.from(tag, "base64url"));
      return Buffer.concat([decipher.update(Buffer.from(data, "base64url")), decipher.final()]).toString("utf8");
    },
  };
}
