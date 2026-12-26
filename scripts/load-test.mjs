// Measures how fast the public catalogue answers while many people use it. It only reads.
// Usage: node scripts/load-test.mjs [--url http://localhost:4000] [--users 100] [--seconds 20] [--pause 1000]
// The pause is the time in milliseconds a person looks at a page. With --pause 0 the users never wait, which shows the limit.
import http from "node:http";
import https from "node:https";
import { parseArgs } from "node:util";

const { values } = parseArgs({ options: { url: { type: "string", default: "http://localhost:4000" }, users: { type: "string", default: "100" }, seconds: { type: "string", default: "20" }, pause: { type: "string", default: "1000" } } });
const [users, seconds, pause] = [Number(values.users), Number(values.seconds), Number(values.pause)];
const TARGET_MS = 300;
const client = values.url.startsWith("https:") ? https : http;
const agent = new client.Agent({ keepAlive: true, maxSockets: users });

/** Ends when the whole answer has arrived. */
const get = (path) =>
  new Promise((resolve) => {
    const start = performance.now();
    const request = client.get(`${values.url}/v1/store/${path}`, { agent }, (response) => {
      const parts = [];
      response.on("data", (part) => parts.push(part));
      response.on("end", () => resolve({ status: response.statusCode, ms: performance.now() - start, text: () => Buffer.concat(parts).toString() }));
    });
    request.on("error", (error) => resolve({ status: error.code, ms: performance.now() - start, text: () => "" }));
  });
const read = async (path) => {
  const { status, text } = await get(path);
  if (status !== 200) throw new Error(`${path} answered ${status}`);
  return JSON.parse(text());
};

const { data: products } = await read("products?pageSize=48");
const { categories, brands } = await read("product-filters");
if (!products.length) throw new Error("There are no published products to read.");
const any = (list) => list[Math.floor(Math.random() * list.length)];
const word = () => any(any(products).name.split(" ").filter((part) => part.length > 3)) ?? "protein";
const PAGES = {
  "products": () => `products?page=${1 + Math.floor(Math.random() * 3)}`,
  "products, by price": () => `products?sort=${any(["price", "-price"])}&category=${any(categories).value}`,
  "products, filtered": () => `products?brand=${any(brands).value}&inStock=true`,
  "search": () => `products?q=${encodeURIComponent(word())}`,
  "filters": () => `product-filters?category=${any(categories).value}`,
  "one product": () => `products/${any(products).slug}`,
  "menus and settings": () => "content/layout",
};

const times = Object.fromEntries(Object.keys(PAGES).map((name) => [name, []]));
const failures = {};
const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const end = Date.now() + seconds * 1000;
await Promise.all(
  Array.from({ length: users }, async () => {
    await wait(Math.random() * pause);
    while (Date.now() < end) {
      const name = any(Object.keys(PAGES));
      const { status, ms } = await get(PAGES[name]());
      if (status === 200) times[name].push(ms);
      else failures[`${name}: ${status}`] = (failures[`${name}: ${status}`] ?? 0) + 1;
      await wait(pause * (0.5 + Math.random()));
    }
  }),
);
agent.destroy();

const row = (name, list) => {
  const sorted = list.toSorted((a, b) => a - b);
  const at = (share) => Math.round(sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))] ?? 0);
  console.log(`${name.padEnd(20)} ${String(list.length).padStart(7)} ${[0.5, 0.95, 0.99].map((share) => String(at(share)).padStart(7)).join("")}`);
  return at(0.95);
};
console.log(`${users} users for ${seconds}s, ${pause} ms between pages. Times in ms.\n${"".padEnd(20)} answers    50%    95%    99%`);
for (const [name, list] of Object.entries(times)) row(name, list);
const all = Object.values(times).flat();
const slowest = row("all", all);
console.log(`${Math.round(all.length / seconds)} answers a second`);
for (const [name, count] of Object.entries(failures)) console.log(`FAILED ${name}, ${count} times`);
const passed = slowest <= TARGET_MS && !Object.keys(failures).length;
console.log(`${passed ? "PASS" : "FAIL"}: 95% within ${slowest} ms, target ${TARGET_MS} ms`);
process.exitCode = passed ? 0 : 1;
