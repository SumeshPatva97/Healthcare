import type { Services, Transaction } from "../../lib/services.js";
import { issueLink } from "../identity/tokens.js";

export const issueInvite = (tx: Transaction, staffId: bigint) => issueLink(tx, "staff", staffId, "invite");

export const inviteUrl = (adminOrigin: string, token: string) => `${adminOrigin}/accept-invite?token=${token}`;

export function sendInvite({ background, messenger, config }: Pick<Services, "background" | "messenger" | "config">, to: string, token: string): void {
  background(() =>
    messenger.email({
      to,
      subject: "Your Healtheasy Admin account",
      text: `You have been invited to Healtheasy Admin. Open this link within three days to choose your password:\n${inviteUrl(config.adminOrigin, token)}`,
    }),
  );
}
