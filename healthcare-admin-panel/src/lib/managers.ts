import "server-only";
import { api } from "./api/server";

type Person = { id: string; manager: { id: string; name: string } | null };

/** Choices for "Reports to". Only Managers and above can have a team. The current manager stays in the list, or saving a phone number would remove them. */
export async function managerOptions(employee?: Person) {
  const { data } = await api.GET("/v1/admin/employees", { params: { query: { pageSize: 100 } } });
  const people = data?.data.filter((person) => person.role !== "staff" && person.status !== "DISABLED" && person.id !== employee?.id).map(({ id, name }) => ({ id, name })) ?? [];
  const current = employee?.manager;
  if (current && !people.some(({ id }) => id === current.id)) people.push(current);
  return [{ value: "", label: "Nobody" }, ...people.map(({ id, name }) => ({ value: id, label: name }))];
}
