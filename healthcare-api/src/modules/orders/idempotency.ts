import { randomUUID } from "node:crypto";
import { sha256 } from "../../lib/crypto.js";
import { AppError } from "../../lib/errors.js";
import type { Database, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { isDuplicate } from "../customers/helpers.js";

type Request = { caller: string; operation: string; key: string; body: unknown };

/**
 * Does the work once for each key and returns the public ID of the result. A second click, a refresh or a network retry
 * gets the first result. `work` must create the record with the ID it is given. If it fails, the key can be used again.
 */
export async function once(db: Database, { caller, operation, key, body }: Request, work: (tx: Transaction, id: string) => Promise<void>): Promise<{ id: string; repeated: boolean }> {
  const id = randomUUID();
  const requestHash = sha256(JSON.stringify(body));
  try {
    await busyTransaction(db, async (tx) => {
      // The unique key makes a second request wait here until the first has finished.
      await tx.idempotencyKey.create({ data: { caller, operation, key, requestHash, resultId: id } });
      await work(tx, id);
    });
    return { id, repeated: false };
  } catch (error) {
    if (!isDuplicate(error)) throw error;
    const earlier = await db.idempotencyKey.findUnique({ where: { caller_operation_key: { caller, operation, key } } });
    if (!earlier) throw error;
    if (earlier.requestHash !== requestHash) throw new AppError("CONFLICT", "This form was already sent with other details. Open the page again to start a new one.");
    return { id: earlier.resultId, repeated: true };
  }
}
