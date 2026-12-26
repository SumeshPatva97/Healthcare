// Checks that both apps use the shared tokens and that text and controls meet WCAG AA contrast.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const read = (path) => readFileSync(fileURLToPath(new URL(`../${path}`, import.meta.url)), "utf8").replaceAll("\r\n", "\n");
const source = read("docs/design-system/tokens.css");
const failures = [];

for (const app of ["storefront", "admin-panel"]) {
  if (read(`healthcare-${app}/src/styles/tokens.css`) !== source) failures.push(`healthcare-${app} tokens differ from the source`);
}

const themeColours = (selector) => {
  const start = source.indexOf(`${selector} {`);
  if (start < 0) throw new Error(`Theme not found: ${selector}`);
  const block = source.slice(start, source.indexOf("}", start));
  return Object.fromEntries([...block.matchAll(/--([\w-]+): (#[0-9a-f]{6});/g)].map((match) => [match[1], match[2]]));
};

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const value = parseInt(hex.slice(i, i + 2), 16) / 255;
    return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
};

const surfaces = ["bg", "surface", "surface-raised"];
const text = ["text", "text-muted", "accent-text", "herbal", "success", "warning", "danger"];
const pairs = [
  ...text.flatMap((colour) => surfaces.map((surface) => [colour, surface, 4.5])),
  ["on-accent", "accent", 4.5],
  ["on-bar", "bar", 4.5],
  ["bar-link", "bar", 4.5],
  ["on-accent", "accent-hover", 4.5],
  ...["border-strong", "focus", "accent"].flatMap((colour) => surfaces.map((surface) => [colour, surface, 3])),
];

let checked = 0;
for (const [theme, selector] of [["dark", ":root"], ["light", ':root[data-theme="light"]']]) {
  const colours = themeColours(selector);
  for (const [front, back, minimum] of pairs) {
    if (!colours[front] || !colours[back]) throw new Error(`Missing colour in ${theme}: ${front} or ${back}`);
    const ratio = contrast(colours[front], colours[back]);
    checked += 1;
    if (ratio < minimum) failures.push(`${theme}: ${front} on ${back} is ${ratio.toFixed(2)}, needs ${minimum}`);
  }
}

if (failures.length) {
  console.error(failures.join("\n"));
  process.exit(1);
}
console.log(`Design tokens match. ${checked} colour pairs meet the contrast target.`);
