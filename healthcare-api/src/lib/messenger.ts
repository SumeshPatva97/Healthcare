import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { randomUUID } from "node:crypto";

export type Email = { to: string; subject: string; text: string };
export type Sms = { to: string; text: string };

/** Amazon SES and MSG91 adapters arrive in Phase 5. */
export type Messenger = {
  email(message: Email): Promise<void>;
  sms(message: Sms): Promise<void>;
};

/** Test adapter: saves messages as text files on this computer instead of sending them. */
export function createLocalMessenger(folder: string): Messenger {
  const save = async (kind: string, lines: string[]) => {
    await mkdir(folder, { recursive: true });
    const time = new Date().toISOString().replaceAll(/[:.]/g, "-");
    await writeFile(join(folder, `${time}-${kind}-${randomUUID().slice(0, 8)}.txt`), `${lines.join("\n")}\n`);
  };
  return {
    email: ({ to, subject, text }) => save("email", [`To: ${to}`, `Subject: ${subject}`, "", text]),
    sms: ({ to, text }) => save("sms", [`To: ${to}`, "", text]),
  };
}
