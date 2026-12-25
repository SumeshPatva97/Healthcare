// Creates local .env files with random passwords. Existing files are never changed.
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const targets = [".env", "healthcare-api/.env", "healthcare-storefront/.env.local", "healthcare-admin-panel/.env.local"];
const existing = targets.filter((path) => existsSync(at(path)));

if (existing.length) {
  console.log(`Nothing changed. Already present: ${existing.join(", ")}`);
  process.exit(existing.length === targets.length ? 0 : 1);
}

const password = () => randomBytes(24).toString("hex");
const root = password();
const app = password();
const migrator = password();
const redis = password();

const apiEnv = readFileSync(at("healthcare-api/.env.example"), "utf8")
  .replace("healtheasy_app:CHANGE_ME", `healtheasy_app:${app}`)
  .replaceAll("healtheasy_migrator:CHANGE_ME", `healtheasy_migrator:${migrator}`)
  .replace("redis://:CHANGE_ME", `redis://:${redis}`);

const write = (path, text) => writeFileSync(at(path), text, { flag: "wx" });
write(".env", `MYSQL_ROOT_PASSWORD=${root}\nMYSQL_APP_PASSWORD=${app}\nMYSQL_MIGRATOR_PASSWORD=${migrator}\nREDIS_PASSWORD=${redis}\n`);
write("healthcare-api/.env", apiEnv);
for (const name of ["storefront", "admin-panel"]) {
  write(`healthcare-${name}/.env.local`, readFileSync(at(`healthcare-${name}/.env.example`), "utf8"));
}
console.log("Local .env files created.");
