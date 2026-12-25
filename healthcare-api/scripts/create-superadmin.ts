// Creates a Superadmin and prints a single-use invitation link.
// Usage: npm run staff:create-superadmin -- --email you@example.com --name "Your Name"
import { parseArgs } from "node:util";
import { loadEnv } from "../src/config/env.js";
import { email, text } from "../src/http/fields.js";
import { createDatabase } from "../src/lib/dependencies.js";
import { writeAudit } from "../src/modules/audit/audit.js";
import { inviteUrl, issueInvite } from "../src/modules/staff/invite.js";

const { values } = parseArgs({ options: { email: { type: "string" }, name: { type: "string" } } });
const address = email.safeParse(values.email);
const name = text(120).safeParse(values.name);
if (!address.success || !name.success) {
  process.stderr.write('Usage: npm run staff:create-superadmin -- --email you@example.com --name "Your Name"\n');
  process.exit(1);
}

const env = loadEnv(process.env);
const db = createDatabase(env.DATABASE_URL);
try {
  const existing = await db.staffUser.findUnique({ where: { email: address.data }, include: { role: true } });
  // Running this again gives a fresh link, but never changes an account that is already in use.
  if (existing && (existing.status !== "INVITED" || existing.role.key !== "superadmin")) {
    process.stderr.write("An employee with this email already exists. Nothing was changed.\n");
    process.exitCode = 1;
  } else {
    const token = await db.$transaction(async (tx) => {
      const role = await tx.role.findUniqueOrThrow({ where: { key: "superadmin" } });
      const staff = existing ?? (await tx.staffUser.create({ data: { email: address.data, name: name.data, roleId: role.id } }));
      await writeAudit(tx, null, { actor: { type: "SYSTEM" }, action: "employee.superadmin_invited", entity: { type: "staff", id: staff.publicId } });
      return issueInvite(tx, staff.id);
    });
    process.stdout.write(`Open this link within three days to choose a password:\n${inviteUrl(env.ADMIN_ORIGIN, token)}\n`);
  }
} finally {
  await db.$disconnect();
}
