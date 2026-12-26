type Category = { id: string; name: string; parentId: string | null; archived: boolean };

/** Categories in tree order, each named with its parents. */
export function categoryOptions(categories: Category[]): { value: string; label: string }[] {
  const under = (parentId: string | null, prefix: string): { value: string; label: string }[] =>
    categories.filter((category) => category.parentId === parentId && !category.archived).flatMap(({ id, name }) => [{ value: id, label: prefix + name }, ...under(id, `${prefix}${name} › `)]);
  return under(null, "");
}
