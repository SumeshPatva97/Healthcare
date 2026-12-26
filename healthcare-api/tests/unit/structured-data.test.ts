import { describe, expect, it } from "vitest";
import { usableBlocks } from "../../src/modules/cms/drafts.js";
import { readStructuredData } from "../../src/modules/cms/structured-data.js";

const entry = (type: string) => JSON.stringify({ "@context": "https://schema.org", "@type": type });

describe("structured data", () => {
  it("reads plain JSON, a list, and script elements with notes between them", () => {
    expect(readStructuredData(entry("FAQPage")).entries).toHaveLength(1);
    expect(readStructuredData(`[${entry("Article")},${entry("FAQPage")}]`).entries).toHaveLength(2);
    const { entries, problem } = readStructuredData(`Article:\n<script type="application/ld+json">${entry("Article")}</script>\nQuestions:\n<SCRIPT>${entry("FAQPage")}</SCRIPT >`);
    expect([problem, entries.map((item) => item["@type"])]).toEqual([undefined, ["Article", "FAQPage"]]);
    expect(readStructuredData('{"@context":"https://schema.org","@graph":[]}').problem).toBeUndefined();
  });

  it.each([
    ["{", /not valid JSON/],
    ["\"text\"", /curly brackets/],
    ["[null]", /curly brackets/],
    ['{"@type":"Article"}', /@context/],
    ['{"@context":"https://evil.example","@type":"Article"}', /@context/],
    ['{"@context":"https://schema.org"}', /@type/],
    [`<script>${entry("Article")}`, /not complete/],
    [`<script>${entry("Article")}</script><script>{</script>`, /Part 2/],
  ])("explains what is wrong with %s", (pasted, problem) => {
    expect(readStructuredData(pasted)).toEqual({ entries: [], problem: expect.stringMatching(problem) as string });
  });
});

it("leaves out only the sections that are not complete yet", () => {
  const { blocks, incomplete } = usableBlocks([{ type: "text", text: "" }, { type: "text", text: "Ready" }, { type: "html", html: "<b>" }, null]);
  expect([blocks, incomplete]).toEqual([[{ type: "text", text: "Ready" }], [0, 2, 3]]);
});
