import { hash, verify } from "@node-rs/argon2";

// Argon2id is this library's default. The cost follows the OWASP minimum.
const COST = { memoryCost: 19_456, timeCost: 2, parallelism: 1 };

export const hashPassword = (password: string) => hash(password, COST);

let placeholder: Promise<string> | undefined;

/** Takes the same time when there is no such account, so timing does not reveal who is registered. */
export async function verifyPassword(storedHash: string | null | undefined, password: string): Promise<boolean> {
  placeholder ??= hashPassword("no account uses this value");
  const matches = await verify(storedHash ?? (await placeholder), password);
  return matches && Boolean(storedHash);
}
