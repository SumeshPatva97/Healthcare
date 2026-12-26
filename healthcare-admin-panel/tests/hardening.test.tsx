import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { api, session, redirect, twoFactor, jar } = vi.hoisted(() => ({
  api: { GET: vi.fn(), POST: vi.fn(), PUT: vi.fn(), PATCH: vi.fn(), DELETE: vi.fn() },
  session: { id: "me", role: "superadmin", permissions: [] as string[] },
  redirect: vi.fn(),
  twoFactor: { startTwoFactor: vi.fn(), confirmTwoFactor: vi.fn() },
  jar: { getAll: vi.fn(), set: vi.fn() },
}));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));
vi.mock("next/navigation", () => ({ redirect, notFound: vi.fn(), unstable_rethrow: vi.fn() }));
vi.mock("next/headers", () => ({ cookies: async () => jar }));
vi.mock("@/lib/session", () => ({ requireSession: async () => session }));
vi.mock("@/lib/api/server", () => ({ api, load: async (request: Promise<{ data: unknown }>) => (await request).data }));
vi.mock("@/app/(auth)/actions", () => twoFactor);

import nextConfig from "../next.config";
import CataloguePage from "@/app/(app)/catalogue/page";
import { previewPage } from "@/app/(app)/content/actions";
import SitePage from "@/app/(app)/content/site/page";
import EditPage from "@/app/(app)/content/[id]/page";
import EmployeePage from "@/app/(app)/employees/[id]/page";
import NewProductPage from "@/app/(app)/products/new/page";
import ProductPage from "@/app/(app)/products/[id]/page";
import SettingsPage from "@/app/(app)/settings/page";
import ErrorPage from "@/app/error";
import { TwoFactorSetup } from "@/components/two-factor-setup";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { ListFilters, Pager } from "@/components/ui/page-parts";
import { Tick } from "@/components/ui/tick";
import type { FormState } from "@/lib/api/form";

const ok = (data: unknown = {}) => ({ data, response: new Response(null, { status: 200 }) });
const refused = (path: string, message: string) => ({ response: new Response(null, { status: 409 }), error: { error: { code: "CONFLICT", message, fields: [{ path, message }] } } });
/** Answers by the end of the path. Anything else is an empty list. */
const answers = (all: Record<string, unknown>) => api.GET.mockImplementation(async (path: string) => ok(all[path.replace("/v1/admin/", "")] ?? { data: [] }));
const picture = (id: string) => ({ id, url: `https://img.test/${id}.webp`, alt: `Picture ${id}`, width: 10, height: 10 });
const sent = (name: string) => [...document.querySelectorAll<HTMLInputElement>(`input[name="${name}"]`)].map(({ value }) => value);
const at = (id: string) => ({ params: Promise.resolve({ id }), searchParams: Promise.resolve({}) });

beforeEach(() => {
  vi.resetAllMocks();
  session.permissions = [];
});

describe("a product", () => {
  const compliance = { usage: null, warnings: null, allergens: null, storage: null, bestBefore: null, servingSize: null, licenceNumber: null, manufacturerName: null, manufacturerAddress: null, marketerName: null, marketerAddress: null, countryOfOrigin: null, containsScheduleE1: null };
  const product = {
    id: "p1", version: 1, status: "DRAFT", name: "Whey", slug: "whey", brand: { id: "b1", name: "Own" }, classification: { key: "FOOD", name: "Food", herbal: false }, taxClass: null,
    categories: [{ id: "c1", name: "Protein" }], summary: null, description: null, searchKeywords: null, images: [picture("i1")], compliance, nutrients: [], ingredients: [], variants: [], documents: [], missing: [], history: [], publishedAt: null, updatedAt: "2026-12-01T00:00:00.000Z",
  };
  const attributes = { data: [{ id: "a1", name: "Flavour", values: [{ id: "v1", value: "Chocolate" }] }, { id: "a2", name: "Pack", values: [{ id: "v2", value: "1 kg" }] }] };
  const page = (change: object = {}) => {
    answers({ "products/{id}": { ...product, ...change }, attributes });
    return ProductPage(at("p1"));
  };
  beforeEach(() => { session.permissions = ["products:read", "products:update"]; });

  it("sends an image, a category and an ingredient that were added after the page opened", async () => {
    const { rerender } = render(await page());
    rerender(await page({ version: 2, images: [picture("i1"), picture("i2")], categories: [...product.categories, { id: "c2", name: "New" }], ingredients: [{ name: "Milk", quantity: null }] }));
    expect(sent("imageIds")).toEqual(["i1", "i2"]);
    expect(sent("categoryIds")).toEqual(["c1", "c2"]);
    expect(sent("ingredients")).toEqual([JSON.stringify([{ name: "Milk", quantity: "" }])]);
  });

  it("keeps every chosen attribute of a variant when the API refuses it", async () => {
    render(await page());
    api.POST.mockResolvedValue(refused("sku", "This SKU is taken."));
    const form = within(screen.getByRole("button", { name: "Add variant" }).closest("form")!);
    for (const label of ["Variant name", "Net quantity on the label", "SKU"]) await userEvent.type(form.getByLabelText(label), "x");
    await userEvent.type(form.getByLabelText("MRP in rupees"), "10");
    await userEvent.type(form.getByLabelText("Packed weight in grams"), "10");
    await userEvent.selectOptions(form.getByLabelText(/Flavour/), "v1");
    await userEvent.selectOptions(form.getByLabelText(/Pack \(/), "v2");
    await userEvent.click(form.getByRole("button", { name: "Add variant" }));
    expect((await form.findAllByText("This SKU is taken.")).length).toBeGreaterThan(0);
    expect(api.POST.mock.calls[0]![1].body.attributeValueIds).toEqual(["v1", "v2"]);
    expect(form.getByLabelText(/Flavour/)).toHaveValue("v1");
    expect(form.getByLabelText(/Pack \(/)).toHaveValue("v2");
  });

  it("cannot be started by someone who may only look", async () => {
    answers({ brands: { data: [{ id: "b1", name: "Own", archived: false }] }, "regulatory-classes": { data: [] } });
    render(await NewProductPage());
    expect(screen.queryByRole("button", { name: "Create draft" })).not.toBeInTheDocument();
  });
});

it("keeps a manager who is no longer in the list of choices", async () => {
  session.permissions = ["employees:read", "employees:update"];
  answers({ "employees/{id}": { id: "e1", name: "Asha", role: "staff", email: "a@h.test", phone: null, status: "ACTIVE", manager: { id: "m9", name: "Left Last Week" }, modules: [], hasTwoFactor: false, lastLoginAt: null } });
  render(await EmployeePage(at("e1")));
  expect(screen.getByLabelText(/Reports to/)).toHaveValue("m9");
});

describe("catalogue setup", () => {
  const category = { slug: "x", description: null, position: 0, minShelfPercent: null, minShelfDays: null, productCount: 0 };
  beforeEach(() => {
    session.permissions = ["products:read", "products:update"];
    answers({
      categories: { data: [{ ...category, id: "c1", name: "Old", parentId: null, archived: true }, { ...category, id: "c2", name: "Inside old", parentId: "c1", archived: false }] },
      "regulatory-classes": { data: [{ key: "FOOD", name: "Food", fields: [], documents: [] }] },
    });
  });

  it("keeps a category inside its archived parent", async () => {
    render(await CataloguePage());
    expect(screen.getAllByLabelText(/^Inside/).map((select) => (select as HTMLSelectElement).value)).toEqual(["", "c1"]);
  });
  it("offers no saving of requirements to someone who may not change them", async () => {
    render(await CataloguePage());
    expect(screen.queryByRole("button", { name: "Save Food", hidden: true })).toBeNull();
  });
});

describe("website content", () => {
  it("keeps what a page already uses, even when it is not in the lists of choices", async () => {
    session.permissions = ["cms:read", "cms:update", "products:read"];
    const latest = {
      number: 1, title: "Home", excerpt: null, seoTitle: null, seoDescription: null, seoImage: null, canonical: null, noindex: false, schemaMarkup: null, cover: null,
      blocks: [{ type: "image", imageId: "old", caption: null, image: picture("old") }, { type: "products", title: null, productIds: ["p1", "p200"] }, { type: "categories", title: null, categoryIds: ["c9"] }],
    };
    answers({ "pages/{id}": { id: "1", kind: "PAGE", slug: "x", path: "/x", status: "DRAFT", publishedNumber: null, scheduledAt: null, scheduledNumber: null, articleDate: null, latest, versions: [] }, products: { data: [{ id: "p1", name: "Whey" }] } });
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener: vi.fn(), removeEventListener: vi.fn() }));
    render(await EditPage(at("1")));
    expect(JSON.parse(sent("blocks")[0]!)[0]).toMatchObject({ imageId: "old" });
    expect(screen.getByRole("img", { name: "Picture old" })).toBeInTheDocument();
    expect(screen.getByLabelText("Products")).toHaveValue(["p1", "p200"]);
    expect(screen.getByLabelText("Categories")).toHaveValue(["c9"]);
  });

  it("asks before something is deleted for good", async () => {
    session.permissions = ["cms:read", "cms:delete"];
    answers({ faqs: { data: [{ id: "f1", topic: "Delivery", question: "When?", answer: "Soon", position: 0, published: false }] } });
    render(await SitePage());
    expect(screen.getByText("Delete").closest("details")).not.toHaveAttribute("open");
  });

  it("says so when a preview cannot be made", async () => {
    api.POST.mockRejectedValue(new Error("ECONNREFUSED"));
    const form = new FormData();
    form.set("number", "1");
    expect((await previewPage({}, form)).message).toMatch(/could not be reached/);
    api.POST.mockResolvedValue(ok({ url: "https://shop.test/preview" }));
    await previewPage({}, form);
    expect(redirect).toHaveBeenCalledWith("https://shop.test/preview");
  });
});

it("shows settings without a way to save them to someone who may only look", async () => {
  session.permissions = ["settings:read"];
  const text = { legalName: "", gstin: "", address: "", email: "", phone: "", fssaiLicence: "", bankAccountName: "", bankAccountNumber: "", bankIfsc: "", bankName: "", grievanceOfficer: "", dispatchState: null };
  answers({ settings: { stock: {}, business: text, checkout: {}, leads: { fromNewsletter: true } } });
  render(await SettingsPage());
  for (const button of screen.getAllByRole("button")) expect(button).toBeDisabled();
});

describe("lists", () => {
  it("show the filter that is really used after going back to the whole list", () => {
    const statuses = [{ value: "NEW", label: "New" }];
    const { rerender } = render(<ListFilters status="NEW" statuses={statuses} />);
    rerender(<ListFilters statuses={statuses} />);
    expect(screen.getByLabelText("Status")).toHaveValue("");
  });
  it("lead back from a page that no longer exists", () => {
    render(<Pager meta={{ page: 3, pageSize: 20, total: 5 }} query={{ status: "NEW" }} />);
    expect(screen.getByRole("link", { name: "Previous" })).toHaveAttribute("href", "?status=NEW&page=1");
  });
});

describe("forms", () => {
  const failing = async (_state: FormState, data: FormData): Promise<FormState> => ({ message: "Check this.", fields: { title: "Wrong" }, values: Object.fromEntries(data) as Record<string, string> });

  it("keep a tick after an error", async () => {
    render(<ActionForm action={failing} submitLabel="Add"><FormField label="Title" name="title" /><Tick name="published" label="Show" /></ActionForm>);
    await userEvent.click(screen.getByLabelText("Show"));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await screen.findByText("Wrong");
    expect(screen.getByLabelText("Show")).toBeChecked();
  });

  it("stop a file that is too big before it is sent", async () => {
    const action = vi.fn(failing);
    render(<ActionForm action={action} submitLabel="Add"><FormField label="File" name="file" type="file" /></ActionForm>);
    const big = new File(["x"], "a.png", { type: "image/png" });
    Object.defineProperty(big, "size", { value: 7 * 1024 * 1024 });
    await userEvent.upload(screen.getByLabelText(/File/), big);
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(action).not.toHaveBeenCalled();
    await userEvent.upload(screen.getByLabelText(/File/), new File(["x"], "b.png", { type: "image/png" }));
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    expect(action).toHaveBeenCalled();
  });

  it("keep the text and say so when the connection is lost", async () => {
    render(<ActionForm action={async () => Promise.reject(new TypeError("Failed to fetch"))} submitLabel="Save"><FormField label="Title" name="title" /></ActionForm>);
    await userEvent.type(screen.getByLabelText(/Title/), "Long text");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText(/Check your connection/)).toBeInTheDocument();
    expect(screen.getByLabelText(/Title/)).toHaveValue("Long text");
  });

  it("announce success also when the form disappears with it", async () => {
    function Refund() {
      const [open, setOpen] = useState(true);
      const approve = async (): Promise<FormState> => {
        setOpen(false);
        return { ok: true, message: "Refund approved." };
      };
      return open ? <ActionForm action={approve} submitLabel="Approve" /> : <p>Done</p>;
    }
    render(<><p role="status" id="announcements" /><section aria-label="Refund"><Refund /></section></>);
    await userEvent.click(screen.getByRole("button", { name: "Approve" }));
    await screen.findByText("Done");
    await vi.waitFor(() => expect(screen.getByRole("status")).toHaveTextContent("Refund approved."));
    expect(screen.getByRole("region", { name: "Refund" })).toHaveFocus();
  });

  it("are sent once and keep the keyboard focus while they work", async () => {
    let finish: (state: FormState) => void = () => undefined;
    const action = vi.fn(() => new Promise<FormState>((resolve) => { finish = resolve; }));
    render(<ActionForm action={action} submitLabel="Pay"><FormField label="Note" name="note" /></ActionForm>);
    await userEvent.click(screen.getByRole("button", { name: "Pay" }));
    const button = await screen.findByRole("button", { name: "Please wait" });
    expect(button).toBeEnabled();
    expect(button).toHaveFocus();
    await userEvent.click(button);
    await userEvent.type(screen.getByLabelText(/Note/), "x{Enter}");
    finish({ ok: true, message: "Paid." });
    await screen.findByText("Paid.");
    expect(action).toHaveBeenCalledTimes(1);
  });

  it("move to the two-factor code when it is wrong", async () => {
    twoFactor.startTwoFactor.mockResolvedValue({ secret: "ABC", qr: { size: 1, path: "M0 0" } });
    twoFactor.confirmTwoFactor.mockResolvedValue({ message: "Check this.", fields: { code: "That code is not correct." } });
    render(<TwoFactorSetup alreadyOn={false} />);
    await userEvent.click(screen.getByRole("button", { name: "Show the QR code" }));
    await userEvent.type(await screen.findByLabelText("Code from the app"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Turn on" }));
    await screen.findByText("That code is not correct.");
    expect(screen.getByLabelText("Code from the app")).toHaveFocus();
  });
});

it("logs out in the browser also when the API is down or the login has ended", async () => {
  const { logOut } = await vi.importActual<typeof import("@/app/(auth)/actions")>("@/app/(auth)/actions");
  jar.getAll.mockReturnValue(["__Host-healtheasy_staff", "__Host-healtheasy_staff_csrf", "theme"].map((name) => ({ name, value: "x" })));
  api.POST.mockRejectedValue(new Error("ECONNREFUSED"));
  await logOut();
  expect(jar.set.mock.calls.map(([name, value, options]) => [name, value, options.maxAge, options.secure])).toEqual([["__Host-healtheasy_staff", "", 0, true], ["__Host-healtheasy_staff_csrf", "", 0, true]]);
  expect(redirect).toHaveBeenCalledWith("/login");
});

it("tells browsers to use only HTTPS", async () => {
  const [all] = await nextConfig.headers!();
  expect(all!.headers.map(({ key }) => key)).toContain("Strict-Transport-Security");
});

it("offers another try when a page cannot be loaded", async () => {
  const retry = vi.fn();
  render(<ErrorPage retry={retry} />);
  expect(screen.getByRole("heading", { level: 1 })).toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(retry).toHaveBeenCalled();
});
