type Raw = Record<string, string | string[] | undefined>;

/** Reads list filters from the address. Anything unexpected is ignored instead of breaking the page. */
export function listQuery<S extends string>(raw: Raw, statuses: readonly S[]) {
  const one = (name: string) => (typeof raw[name] === "string" ? raw[name].trim() : "");
  const page = Number(one("page"));
  return {
    page: Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1,
    q: one("q").slice(0, 100) || undefined,
    status: statuses.find((status) => status === one("status")),
  };
}
