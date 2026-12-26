// Creates local .env files with random passwords and keys.
// Existing values are never changed. Settings added by a later phase are appended to existing files.
import { randomBytes } from "node:crypto";
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const at = (path) => fileURLToPath(new URL(`../${path}`, import.meta.url));
const API = "healthcare-api/.env";
const WEBSITES = ["healthcare-storefront/.env.local", "healthcare-admin-panel/.env.local"];
const read = (path) => readFileSync(at(path), "utf8");
const secret = (bytes) => randomBytes(bytes).toString("hex");
const parse = (text) => Object.fromEntries([...text.matchAll(/^([A-Z_]+)=(.*)$/gm)].map(([, name, value]) => [name, value.trim()]));

if (existsSync(at(".env")) !== existsSync(at(API))) {
  console.error("Only one of .env and healthcare-api/.env exists. Their passwords must match, so restore the missing file.");
  process.exit(1);
}

if (!existsSync(at(".env"))) {
  const [root, app, migrator, redis] = Array.from({ length: 4 }, () => secret(24));
  writeFileSync(at(".env"), `MYSQL_ROOT_PASSWORD=${root}\nMYSQL_APP_PASSWORD=${app}\nMYSQL_MIGRATOR_PASSWORD=${migrator}\nREDIS_PASSWORD=${redis}\n`, { flag: "wx" });
  const text = read("healthcare-api/.env.example")
    .replace("healtheasy_app:CHANGE_ME", `healtheasy_app:${app}`)
    .replaceAll("healtheasy_migrator:CHANGE_ME", `healtheasy_migrator:${migrator}`)
    .replace("redis://:CHANGE_ME", `redis://:${redis}`)
    .replaceAll(/=CHANGE_ME$/gm, () => `=${secret(32)}`);
  writeFileSync(at(API), text, { flag: "wx" });
  console.log("Local .env files created.");
}

/** Appends settings that are in the example file but missing here. */
function addMissing(path, example, known = {}) {
  const current = existsSync(at(path)) ? read(path) : "";
  const missing = Object.entries(parse(read(example))).filter(([name]) => !(name in parse(current)));
  if (!missing.length) return;
  const lines = missing.map(([name, value]) => `${name}=${known[name] ?? (value === "CHANGE_ME" ? secret(32) : value)}`);
  appendFileSync(at(path), `${current && !current.endsWith("\n") ? "\n" : ""}${lines.join("\n")}\n`);
  console.log(`${path}: added ${missing.map(([name]) => name).join(", ")}`);
}

addMissing(API, "healthcare-api/.env.example");
const { INTERNAL_API_KEY } = parse(read(API));
for (const path of WEBSITES) addMissing(path, path.replace(".env.local", ".env.example"), { INTERNAL_API_KEY });
