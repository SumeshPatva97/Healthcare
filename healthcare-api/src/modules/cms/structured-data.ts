type Entry = Record<string, unknown>;

export const STRUCTURED_DATA_MAX = 20_000;
const SCRIPT = /<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi;
const isEntry = (value: unknown): value is Entry => typeof value === "object" && value !== null && !Array.isArray(value);

/**
 * Reads schema.org data as SEO tools hand it over: the JSON alone, or one or more script elements with notes between them.
 * The website never shows the pasted text. It writes the entries out again from the values read here.
 */
export function readStructuredData(pasted: string): { entries: Entry[]; problem?: string } {
  const wrong = (problem: string) => ({ entries: [], problem });
  const elements = [...pasted.matchAll(SCRIPT)].map(([, inside = ""]) => inside);
  if (!elements.length && /<\/?script/i.test(pasted)) return wrong("A script element is not complete. Paste everything up to </script>.");
  const entries: Entry[] = [];
  for (const [index, piece] of (elements.length ? elements : [pasted]).entries()) {
    const where = elements.length > 1 ? `Part ${index + 1}: ` : "";
    let value: unknown;
    try {
      value = JSON.parse(piece);
    } catch {
      return wrong(`${where}This is not valid JSON. Check it with the tool that made it.`);
    }
    for (const entry of Array.isArray(value) ? value : [value]) {
      if (!isEntry(entry)) return wrong(`${where}Each entry must be inside curly brackets.`);
      const context = entry["@context"];
      if (!(typeof context === "string" && /^https?:\/\/(?:www\.)?schema\.org\/?$/.test(context))) return wrong(`${where}Add "@context": "https://schema.org".`);
      if (typeof entry["@type"] !== "string" && !Array.isArray(entry["@type"]) && !Array.isArray(entry["@graph"])) return wrong(`${where}Add "@type", such as "BlogPosting".`);
      entries.push(entry);
    }
  }
  return { entries };
}
