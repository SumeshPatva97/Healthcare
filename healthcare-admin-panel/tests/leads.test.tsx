import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api, session, redirect } = vi.hoisted(() => ({
  api: { GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() },
  session: { permissions: [] as string[] },
  redirect: vi.fn(),
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect, notFound: vi.fn() }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api, load: async (request: Promise<{ data: unknown }>) => (await request).data }));
// React in the browser cannot wait for a server component inside a page. Its fields are tested by calling it.
vi.mock("@/app/(app)/leads/fields", async (original) => ({ ...(await original<object>()), ContactFields: () => <FormField label="Phone" name="phone" /> }));

import { addLead, deleteLead, editLead } from "@/app/(app)/leads/actions";
import { fromPerson, happened, particulars, reminder } from "@/app/(app)/leads/labels";
import NewLeadPage from "@/app/(app)/leads/new/page";
import LeadsPage from "@/app/(app)/leads/page";
import LeadPage from "@/app/(app)/leads/[id]/page";
import SettingsPage from "@/app/(app)/settings/page";
import { FormField } from "@/components/ui/action-form";

const PAST = "2026-12-03T10:00:00.000Z";
const FUTURE = "2099-01-05T04:30:00.000Z";
const row = { id: "l1", source: "CONTACT_FORM", status: "NEW", name: "Asha", email: "a@shop.test", phone: "+919800000000", company: null, product: null, assignee: null, waitingSince: null, followUpAt: null, createdAt: PAST };
const lead = { ...row, lostReason: null, followUpNote: null, convertedAt: null, updatedAt: PAST, customer: null, organisation: null, activities: [], others: [], matches: { customers: [], organisations: [] } };
const asha = { id: "c1", name: "Asha", email: "a@shop.test" };
const ravi = { id: "c2", name: "Ravi", email: "r@shop.test" };
const ALL = ["leads:read", "leads:update", "leads:assign", "leads:delete", "employees:read", "customers:read", "organisations:read"];

const ok = (data: object = {}) => ({ data, response: new Response(null, { status: 200 }) });
const refused = (status: number, code: string, message: string, fields?: object[]) => ({ response: new Response(null, { status }), error: { error: { code, message, fields } } });
const button = (name: string) => screen.queryByRole("button", { name, hidden: true });
const formOf = (name: string) => within(button(name)!.closest("form")!);
const body = (call: typeof api.POST) => call.mock.calls[0]?.[1].body as unknown;

const show = async (change: object = {}, permissions = ALL) => {
  session.permissions = permissions;
  api.GET.mockImplementation(async (path: string) => ok(path.endsWith("/employees") ? { data: [{ id: "e1", name: "Meera" }] } : { ...lead, ...change }));
  return render(await LeadPage({ params: Promise.resolve({ id: "l1" }), searchParams: Promise.resolve({}) }));
};

beforeEach(() => {
  vi.resetAllMocks();
  for (const call of [api.POST, api.PUT, api.PATCH, api.DELETE]) call.mockResolvedValue(ok());
});

describe("lead list", () => {
  const open = async (rows: object[], query: Record<string, string> = {}, permissions = ["leads:read"]) => {
    session.permissions = permissions;
    api.GET.mockResolvedValue(ok({ data: rows, meta: { page: 1, pageSize: 20, total: 40 } }));
    render(await LeadsPage({ params: Promise.resolve({}), searchParams: Promise.resolve(query) }));
  };

  it("says in words who waits for an answer and which reminder is overdue", async () => {
    await open([{ ...row, waitingSince: PAST, followUpAt: PAST }, { ...row, id: "l2", name: "Ravi", followUpAt: FUTURE }]);
    const [, first, second] = screen.getAllByRole("row");
    expect(first).toHaveTextContent("Waiting for an answer");
    expect(first).toHaveTextContent("Overdue: was due 3 Dec 2026");
    expect(second).not.toHaveTextContent(/Waiting for an answer|Overdue/);
    expect(second).toHaveTextContent("Due 5 Jan 2099");
  });

  it("passes known filters on, ignores others and keeps them in the pager", async () => {
    await open([row], { waiting: "true", followUp: "due", source: "NONSENSE", assigned: "me" });
    expect(api.GET.mock.calls[0]?.[1].params.query).toMatchObject({ waiting: "true", followUp: "due", source: undefined, assigned: "me" });
    expect(screen.getByRole("link", { name: "Next" })).toHaveAttribute("href", "?assigned=me&waiting=true&followUp=due&page=2");
  });

  it("offers a new lead only to those who may add one", async () => {
    await open([row]);
    expect(screen.queryByRole("link", { name: "Add lead" })).toBeNull();
    await open([row], {}, ["leads:read", "leads:create"]);
    expect(screen.getByRole("link", { name: "Add lead" })).toHaveAttribute("href", "/leads/new");
  });
});

describe("adding a lead", () => {
  it("offers to add it anyway after a double, without losing what was typed", async () => {
    session.permissions = ["leads:create"];
    render(await NewLeadPage());
    await userEvent.selectOptions(screen.getByLabelText("How they reached us"), "EVENT");
    await userEvent.type(screen.getByLabelText(/Phone/), "9800000000");
    await userEvent.type(screen.getByLabelText(/Note/), "Met at the fair");
    expect(screen.queryByLabelText(/Add it anyway/)).toBeNull();

    api.POST.mockResolvedValueOnce(refused(409, "CONFLICT", "There is already an open lead."));
    await userEvent.click(button("Add lead")!);
    const tick = await screen.findByLabelText(/Add it anyway/);
    expect(tick).not.toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("There is already an open lead.");
    expect(screen.getByLabelText("How they reached us")).toHaveValue("EVENT");
    expect(screen.getByLabelText(/Phone/)).toHaveValue("9800000000");
    expect(screen.getByLabelText(/Note/)).toHaveValue("Met at the fair");

    api.POST.mockResolvedValueOnce(ok({ id: "l9" }));
    await userEvent.click(tick);
    await userEvent.click(button("Add lead")!);
    await vi.waitFor(() => expect(redirect).toHaveBeenCalledWith("/leads/l9"));
    expect(api.POST.mock.calls.map(([, { body: sent }]) => sent)).toEqual([expect.objectContaining({ anyway: false }), expect.objectContaining({ source: "EVENT", phone: "9800000000", note: "Met at the fair", anyway: true })]);
  });

  it("does not offer it for an ordinary mistake", async () => {
    api.POST.mockResolvedValue(refused(400, "VALIDATION_FAILED", "Check this.", [{ path: "email", message: "Enter an email address or a phone number." }]));
    const state = await addLead({}, new FormData());
    expect(state.fields).toEqual({ email: "Enter an email address or a phone number." });
    expect(state.values?.anyway).toBeUndefined();
  });

  it("is refused without the permission", async () => {
    session.permissions = ["leads:read"];
    render(await NewLeadPage());
    expect(button("Add lead")).toBeNull();
  });
});

describe("contact fields", () => {
  it("keep a product that is not in the list, also for people who may not read products", async () => {
    const { ContactFields } = await vi.importActual<typeof import("@/app/(app)/leads/fields")>("@/app/(app)/leads/fields");
    const about = { ...lead, product: { id: "old", name: "Old whey" } } as unknown as Parameters<typeof ContactFields>[0]["lead"];
    api.GET.mockResolvedValue(ok({ data: [{ id: "p1", name: "Whey" }] }));
    const { unmount } = render(await ContactFields({ lead: about, mayReadProducts: true }));
    expect(screen.getByLabelText(/Asks about/)).toHaveValue("old");
    unmount();
    const { container } = render(await ContactFields({ lead: about, mayReadProducts: false }));
    expect(container.querySelector("input[name=productId]")).toHaveValue("old");
  });

  it("are saved with the version the employee was looking at, and empty boxes as nothing", async () => {
    const form = new FormData();
    for (const [name, value] of Object.entries({ id: "l1", updatedAt: PAST, name: "Asha", email: "", phone: "9800000000", company: " ", productId: "" })) form.set(name, value);
    await editLead({}, form);
    expect(body(api.PATCH)).toEqual({ name: "Asha", email: null, phone: "9800000000", company: null, productId: null, updatedAt: PAST });
  });
});

describe("lead page", () => {
  it("shows no form and no links to people who may only read", async () => {
    await show({ status: "CONVERTED", customer: asha, organisation: { id: "o1", name: "Gym" } }, ["leads:read"]);
    expect(screen.queryByRole("button", { hidden: true })).toBeNull();
    expect(screen.queryByRole("link", { name: "Gym" })).toBeNull();
    expect(screen.getByRole("link", { name: "a@shop.test" })).toHaveAttribute("href", "mailto:a@shop.test");
    expect(screen.getByRole("link", { name: "+919800000000" })).toHaveAttribute("href", "tel:+919800000000");
  });

  it("links the accounts, and offers no change of status after conversion", async () => {
    await show({ status: "CONVERTED", customer: asha, organisation: { id: "o1", name: "Gym" } });
    expect(screen.getByRole("link", { name: "Asha" })).toHaveAttribute("href", "/customers/c1");
    expect(screen.getByRole("link", { name: "Gym" })).toHaveAttribute("href", "/organisations/o1");
    for (const name of ["Save status", "Open again", "Set reminder", "Mark as lost", "Convert lead"]) expect(button(name)).toBeNull();
  });

  it("needs a reason for a lost lead, and lets it be opened again", async () => {
    const { unmount } = await show();
    const reason = formOf("Mark as lost").getByLabelText("Reason");
    expect(reason).toBeRequired();
    await userEvent.type(reason, "Too expensive");
    await userEvent.click(button("Mark as lost")!);
    await vi.waitFor(() => expect(body(api.POST)).toEqual({ status: "LOST", reason: "Too expensive" }));
    unmount();
    await show({ status: "LOST", lostReason: "Too expensive" });
    expect(button("Open again")).toBeInTheDocument();
    expect(button("Set reminder")).toBeNull();
  });

  it("does not offer the status the lead already has, because the API refuses it", async () => {
    await show({ status: "CONTACTED" });
    const options = within(screen.getByLabelText("New status")).getAllByRole("option").map(({ textContent }) => textContent);
    expect(options).toEqual(["Choose", "New", "Interested", "Follow up", "Qualified"]);
  });

  it("shows and saves reminders in Indian time", async () => {
    await show({ followUpAt: FUTURE, followUpNote: "Call back" });
    const at = formOf("Move reminder").getByLabelText(/Date and time/);
    expect(at).toHaveValue("2099-01-05T10:00");
    await userEvent.clear(at);
    await userEvent.type(at, "2099-01-06T00:15");
    await userEvent.click(button("Move reminder")!);
    await vi.waitFor(() => expect(body(api.PUT)).toEqual({ at: "2099-01-05T18:45:00.000Z", note: "Call back" }));
  });

  it("lets only those who may read employees assign", async () => {
    const { unmount } = await show({}, ["leads:read", "leads:assign"]);
    expect(button("Save assignment")).toBeNull();
    unmount();
    await show();
    await userEvent.selectOptions(screen.getByLabelText(/Employee/), "Meera");
    await userEvent.click(button("Save assignment")!);
    await vi.waitFor(() => expect(body(api.POST)).toEqual({ employeeId: "e1" }));
  });

  it("goes back to the list after deleting, but stays when it failed", async () => {
    await show();
    expect(screen.getByText("Delete this lead").closest("details")).not.toHaveAttribute("open");
    api.DELETE.mockResolvedValueOnce(refused(404, "NOT_FOUND", "This lead was not found."));
    await userEvent.click(button("Delete lead for good")!);
    expect(await screen.findByText("This lead was not found.")).toBeInTheDocument();
    expect(redirect).not.toHaveBeenCalled();
    await deleteLead({}, new FormData());
    expect(redirect).toHaveBeenCalledWith("/leads");
  });
});

describe("conversion", () => {
  const options = (label: RegExp) => within(formOf("Convert lead").getByLabelText(label)).getAllByRole("option").map(({ textContent }) => textContent);
  const convert = async () => {
    await userEvent.click(button("Convert lead")!);
    await vi.waitFor(() => expect(api.POST).toHaveBeenCalled());
    return body(api.POST);
  };

  it("links the only match", async () => {
    await show({ matches: { customers: [asha], organisations: [{ id: "o1", name: "Gym" }] } });
    expect(options(/Customer account/)).toEqual(["Asha, a@shop.test"]);
    expect(options(/Business account/)).toEqual(["Do not link", "Gym"]);
    expect(await convert()).toEqual({ customerId: "c1", organisationId: null });
  });

  it("asks which one when several match", async () => {
    await show({ matches: { customers: [asha, ravi], organisations: [] } });
    const choice = formOf("Convert lead").getByLabelText(/Customer account/);
    expect(choice).toBeRequired();
    expect(choice).toHaveValue("");
    await userEvent.selectOptions(choice, "c2");
    expect(await convert()).toEqual({ customerId: "c2", organisationId: null });
  });

  it("keeps the account of a business application", async () => {
    await show({ customer: { id: "c9", name: "Owner" }, organisation: { id: "o1", name: "Gym" }, matches: { customers: [asha], organisations: [{ id: "o1", name: "Gym" }] } });
    expect(options(/Customer account/)).toEqual(["Owner, already linked", "Asha, a@shop.test"]);
    expect(options(/Business account/)).toEqual(["Gym"]);
    expect(await convert()).toEqual({ customerId: null, organisationId: "o1" });
  });

  it("says that nothing will be linked without a match", async () => {
    await show();
    expect(screen.getByText(/converted without a link/)).toBeInTheDocument();
    expect(await convert()).toEqual({ customerId: null, organisationId: null });
  });
});

describe("history", () => {
  const activity = { id: "1", by: null, body: null, data: null, createdAt: PAST };

  it("tells apart what the person wrote and what staff did", async () => {
    await show({ activities: [
      { ...activity, type: "CREATED", body: "Is it vegan?", data: { source: "PRODUCT_FORM", name: "Asha", email: "a@shop.test", phone: null, product: "Whey" } },
      { ...activity, id: "2", type: "NOTE", by: "Meera", body: "Told them yes" },
    ] });
    expect(screen.getByText("Is it vegan?").closest("li")).toHaveTextContent("From the person");
    expect(screen.getByText("Told them yes").closest("li")).not.toHaveTextContent("From the person");
    expect(fromPerson({ type: "CREATED", by: "Meera" })).toBe(false);
  });

  it("is written in plain words", () => {
    const say = (type: string, data: object | null, by: string | null = "Meera") => happened({ type, by, data } as Parameters<typeof happened>[0]);
    expect(say("CREATED", { source: "WALK_IN", name: "Asha" })).toBe("Meera added this lead (Walk-in)");
    expect(say("MESSAGE", { source: "FEEDBACK_FORM", name: "Asha" }, null)).toBe("Asha sent feedback");
    expect(say("STATUS", { from: "NEW", to: "FOLLOW_UP" })).toBe("Meera changed the status from New to Follow up");
    expect(say("ASSIGNED", { from: null, to: "Ravi" })).toBe("Meera assigned this lead to Ravi");
    expect(say("ASSIGNED", { from: "Ravi", to: null })).toBe("Meera removed the assignment");
    expect(say("REMINDER_SET", { at: FUTURE })).toMatch(/^Meera set a reminder for 5 Jan 2099/);
    expect(say("CONVERTED", { from: "NEW" })).toBe("Meera converted this lead");
  });

  it("shows changed details, and contact details that differ from the lead", () => {
    const lines = (type: string, data: object) => particulars({ type, data } as Parameters<typeof particulars>[0], lead);
    expect(lines("EDITED", { phone: { from: null, to: "+919800000000" }, product: { from: "Whey", to: null } })).toEqual(["Phone: nothing changed to +919800000000", "Product: Whey changed to nothing"]);
    expect(lines("MESSAGE", { name: "Asha", email: "other@shop.test", phone: null, product: "Whey" })).toEqual(["Email given: other@shop.test", "About Whey"]);
    expect(lines("STATUS", { from: "NEW", to: "LOST" })).toEqual([]);
  });
});

it("calls a reminder overdue only after its time", () => {
  expect(reminder(null)).toBeNull();
  expect(reminder(FUTURE)?.overdue).toBe(false);
  expect(reminder(PAST)?.overdue).toBe(true);
});

it("switches leads from newsletter sign-ups on and off", async () => {
  session.permissions = ["settings:read", "settings:update"];
  api.GET.mockResolvedValue(ok({ stock: {}, business: {}, checkout: {}, leads: { fromNewsletter: true } }));
  render(await SettingsPage());
  const tick = screen.getByLabelText(/newsletter sign-up/);
  expect(tick).toBeChecked();
  await userEvent.click(tick);
  await userEvent.click(screen.getByRole("button", { name: "Save lead settings" }));
  await vi.waitFor(() => expect(body(api.PATCH)).toEqual({ leads: { fromNewsletter: false } }));
});
