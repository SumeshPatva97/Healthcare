type Raw = Record<string, string | string[] | undefined>;

const one = (raw: Raw, name: string) => (typeof raw[name] === "string" ? raw[name].trim() : "");
export const choice = <S extends string>(raw: Raw, name: string, allowed: readonly S[]) => allowed.find((value) => value === one(raw, name));
/** A day such as 2027-03-31. */
export const day = (raw: Raw, name: string) => /^\d{4}-\d{2}-\d{2}$/.exec(one(raw, name))?.[0];

/** Reads list filters from the address. Anything unexpected is ignored instead of breaking the page. */
export function listQuery<S extends string>(raw: Raw, statuses: readonly S[]) {
  const page = Number(one(raw, "page"));
  return {
    page: Number.isInteger(page) && page > 0 && page <= 10_000 ? page : 1,
    q: one(raw, "q").slice(0, 100) || undefined,
    status: choice(raw, "status", statuses),
  };
}
