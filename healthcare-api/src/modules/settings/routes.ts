import { z } from "../../http/openapi.js";
import { defineRoute, type RouteDefinition } from "../../http/routes.js";
import { AppError } from "../../lib/errors.js";
import { hasRecentTwoFactor } from "../../http/guard.js";
import type { Services, Transaction } from "../../lib/services.js";
import { busyTransaction } from "../../lib/transactions.js";
import { staffActor } from "../access/actor.js";
import { diff, writeAudit } from "../audit/audit.js";
import { refreshSellUntil } from "../stock/shelf-life.js";
import { businessSettings, checkoutSettings, leadSettings, readSetting, stockSettings } from "./settings.js";

const settingsView = z.object({ stock: stockSettings, business: businessSettings, checkout: checkoutSettings, leads: leadSettings }).openapi("Settings");

const BANK_DETAILS = ["bankAccountName", "bankAccountNumber", "bankIfsc", "bankName"];

export function settingsRoutes({ db }: Services): RouteDefinition[] {
  const load = async (tx: Transaction) => ({ stock: await readSetting(tx, "stock"), business: await readSetting(tx, "business"), checkout: await readSetting(tx, "checkout"), leads: await readSetting(tx, "leads") });
  return [
    defineRoute({
      method: "get",
      path: "/v1/admin/settings",
      summary: "Business settings",
      access: { kind: "staff", permission: "settings:read" },
      responses: { 200: { description: "The settings", schema: settingsView } },
      handler: () => load(db),
    }),
    defineRoute({
      method: "patch",
      path: "/v1/admin/settings",
      summary: "Change business settings. New shelf life limits apply to existing batches at once.",
      access: { kind: "staff", permission: "settings:update" },
      body: z.object({ stock: stockSettings.optional(), business: businessSettings.optional(), checkout: checkoutSettings.optional(), leads: leadSettings.optional() }).refine(({ stock, business, checkout, leads }) => stock || business || checkout || leads, "Nothing to change."),
      responses: { 200: { description: "Saved", schema: settingsView } },
      handler: ({ staff, body, meta }) =>
        busyTransaction(db, async (tx) => {
          for (const key of ["stock", "business", "checkout", "leads"] as const) {
            const value = body[key];
            if (!value) continue;
            const changes = diff(await readSetting(tx, key), value);
            if (!changes) continue;
            // Buyers send their money to this account.
            if (BANK_DETAILS.some((name) => name in changes) && !hasRecentTwoFactor(staff)) throw new AppError("REAUTHENTICATION_REQUIRED", "Enter a new two-factor code to change the bank account.");
            await tx.setting.update({ where: { key }, data: { value } });
            if (key === "stock") await refreshSellUntil(tx);
            await writeAudit(tx, meta, { actor: staffActor(staff), action: "settings.changed", entity: { type: "settings", id: key }, changes });
          }
          return load(tx);
        }),
    }),
  ];
}
