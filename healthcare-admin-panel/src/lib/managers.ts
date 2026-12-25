import "server-only";
import { api } from "./api/server";

/** Choices for "Reports to". Only Managers and above can have a team. */
export async function managerOptions(exceptId?: string) {
  const { data } = await api.GET("/v1/admin/employees", { params: { query: { pageSize: 100 } } });
  const people = data?.data.filter((person) => person.role !== "staff" && person.status !== "DISABLED" && person.id !== exceptId) ?? [];
  return [{ value: "", label: "Nobody" }, ...people.map(({ id, name }) => ({ value: id, label: name }))];
}
