import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ActionForm, FormField } from "@/components/ui/action-form";
import { CheckboxGroup } from "@/components/ui/checkbox-group";
import { submit, typedValues, type FormState } from "@/lib/api/form";
import { clientIp, parseSetCookie } from "@/lib/api/transfer";
import { listQuery } from "@/lib/search-params";
import { contentSecurityPolicy } from "@/proxy";

const form = (values: Record<string, string>) => {
  const data = new FormData();
  for (const [name, value] of Object.entries(values)) data.set(name, value);
  return data;
};
const answer = (status: number, error?: unknown) => async () => ({ response: new Response(null, { status }), error });

describe("submit", () => {
  it("places API errors next to their fields and keeps what was typed, except passwords and codes", async () => {
    const error = { error: { code: "VALIDATION_FAILED", message: "Some details need correcting.", fields: [{ path: "email", message: "Enter a valid email address." }] } };
    const state = await submit(form({ email: "x", password: "secret", twoFactorCode: "123456" }), answer(400, error), "Saved");
    expect(state).toEqual({ message: "Some details need correcting.", fields: { email: "Enter a valid email address." }, values: { email: "x" } });
  });

  it("explains an unreachable or broken server without failing", async () => {
    const offline = await submit(form({}), async () => Promise.reject(new Error("ECONNREFUSED")), "Saved");
    expect(offline.message).toMatch(/could not be reached/);
    expect((await submit(form({}), answer(502, "<html>"), "Saved")).message).toMatch(/went wrong/);
  });

  it("does not send React's own form fields back", () => {
    expect(typedValues(form({ $ACTION_ID: "x", name: "A" }))).toEqual({ name: "A" });
  });
});

describe("ActionForm", () => {
  it("shows an error at its field, keeps the text and moves focus there", async () => {
    const action = async (_state: FormState, data: FormData): Promise<FormState> => ({ message: "Check this.", fields: { email: "Wrong" }, values: typedValues(data) });
    render(<ActionForm action={action} submitLabel="Save"><FormField label="Email" name="email" required /></ActionForm>);
    await userEvent.type(screen.getByLabelText("Email"), "abc");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const input = await screen.findByLabelText("Email");
    await vi.waitFor(() => expect(input).toHaveFocus());
    expect(input).toHaveValue("abc");
    expect(input).toHaveAccessibleDescription("Wrong");
  });

  it("asks for a 2FA code only when needed, and sends it with the same choices", async () => {
    const seen: FormData[] = [];
    const action = async (_state: FormState, data: FormData): Promise<FormState> => {
      seen.push(data);
      return data.get("twoFactorCode") ? { ok: true, message: "Saved." } : { needsCode: true, message: "Enter a new two-factor code to confirm this change." };
    };
    render(
      <ActionForm action={action} submitLabel="Save">
        <CheckboxGroup legend="Modules" name="modules" selected={["orders"]} options={[{ value: "orders", label: "Orders" }, { value: "stock", label: "Stock" }]} />
      </ActionForm>,
    );
    expect(screen.queryByLabelText("Two-factor code")).not.toBeInTheDocument();
    await userEvent.click(screen.getByLabelText("Stock"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await userEvent.type(await screen.findByLabelText("Two-factor code"), "123456");
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(seen[1]?.getAll("modules")).toEqual(["orders", "stock"]);
    expect(seen[1]?.get("twoFactorCode")).toBe("123456");
  });
});

describe("ticked boxes after saving", () => {
  it("still show what was saved, so the next save is not the opposite", async () => {
    const seen: string[][] = [];
    const action = async (_state: FormState, data: FormData): Promise<FormState> => {
      seen.push(data.getAll("modules") as string[]);
      return { ok: true, message: `Saved ${seen.length}` };
    };
    render(
      <ActionForm action={action} submitLabel="Save" keepValues>
        <CheckboxGroup legend="Modules" name="modules" selected={[]} options={[{ value: "stock", label: "Stock" }]} />
      </ActionForm>,
    );
    await userEvent.click(screen.getByLabelText("Stock"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved 1");
    expect(screen.getByLabelText("Stock")).toBeChecked();
    await userEvent.click(screen.getByLabelText("Stock"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    await screen.findByText("Saved 2");
    expect(screen.getByLabelText("Stock")).not.toBeChecked();
    expect(seen).toEqual([["stock"], []]);
  });
});

describe("passing the login between browser and API", () => {
  it("reads a session cookie and a removed cookie", () => {
    expect(parseSetCookie("healtheasy_staff=abc; Max-Age=43200; Path=/; Expires=x; HttpOnly; Secure; SameSite=Lax")).toEqual({
      name: "healtheasy_staff",
      value: "abc",
      options: { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 43200 },
    });
    expect(parseSetCookie("healtheasy_staff=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT")?.options.maxAge).toBe(0);
    expect(parseSetCookie("broken")).toBeNull();
  });

  it("uses the address added by our own load balancer", () => {
    expect(clientIp("1.1.1.1, 203.0.113.9")).toBe("203.0.113.9");
    expect(clientIp(null)).toBe("");
  });
});

describe("page safety", () => {
  it("allows no unmarked scripts in production", () => {
    const policy = contentSecurityPolicy("abc", false);
    expect(policy).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic';");
    expect(policy).not.toMatch(/unsafe/);
  });

  it("ignores unexpected list filters", () => {
    expect(listQuery({ page: "-1", status: "HACK", q: ["a", "b"] }, ["OPEN"])).toEqual({ page: 1, q: undefined, status: undefined });
    expect(listQuery({ page: "3", status: "OPEN", q: " a " }, ["OPEN"])).toEqual({ page: 3, q: "a", status: "OPEN" });
  });
});
