export type MenuRow = { label: string; href: string; inside: string };
export type MenuTree = { label: string; href: string; children: { label: string; href: string }[] }[];

/** The editor shows a menu as one list. A row marked as inside belongs to the main link above it. */
export const menuRows = (items: MenuTree): MenuRow[] =>
  items.flatMap(({ label, href, children }) => [{ label, href, inside: "" }, ...children.map((child) => ({ ...child, inside: "yes" }))]);

/** Returns null when the first row has nothing above it to belong to. */
export function menuFrom(rows: MenuRow[]): MenuTree | null {
  const items: MenuTree = [];
  for (const { label, href, inside } of rows) {
    if (!inside.trim()) items.push({ label, href, children: [] });
    else if (items.length) items.at(-1)!.children.push({ label, href });
    else return null;
  }
  return items;
}

/** The API names a link by its place in the tree. The editor needs its row number. */
export function menuErrors(items: MenuTree, fields: Record<string, string>): Record<string, string> {
  const paths = items.flatMap(({ children }, main) => [`items.${main}`, ...children.map((_child, index) => `items.${main}.children.${index}`)]);
  return Object.fromEntries(
    Object.entries(fields).map(([path, message]) => {
      const at = path.lastIndexOf(".");
      const row = paths.indexOf(path.slice(0, at));
      return [row < 0 ? path : `items.${row}${path.slice(at)}`, message];
    }),
  );
}
