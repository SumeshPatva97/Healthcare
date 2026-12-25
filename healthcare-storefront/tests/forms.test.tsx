import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { ActionForm, FormCheckbox, FormField, FormSelect } from "@/components/ui/action-form";
import { submit, typedValues, type FormAction } from "@/lib/api/form";
import { parseSetCookie } from "@/lib/api/set-cookie";
import { deviceName } from "@/lib/device";
import { contentSecurityPolicy } from "@/proxy";

function formOf(values: Record<string, string>) {
  const form = new FormData();
  for (const [name, value] of Object.entries(values)) form.set(name, value);
  return form;
}

const failure = (status: number, error: object) => async () => ({ error: { error }, response: new Response(null, { status }) });

describe("ActionForm", () => {
  const states = [{ value: "", label: "Choose a state" }, { value: "27", label: "Maharashtra" }];

  it("puts each error next to its field, moves there and keeps what was typed", async () => {
    const action: FormAction = async (_state, form) => ({ message: "Some details need correcting.", fields: { pincode: "Enter a 6-digit PIN code." }, values: typedValues(form) });
    render(
      <ActionForm action={action} submitLabel="Save">
        <FormField label="City" name="city" required />
        <FormField label="PIN code" name="pincode" required />
        <FormSelect label="State" name="stateCode" required options={states} />
        <FormCheckbox name="isDefault" label="Main address" />
      </ActionForm>,
    );
    await userEvent.type(screen.getByLabelText("City"), "Pune");
    await userEvent.type(screen.getByLabelText("PIN code"), "12");
    await userEvent.selectOptions(screen.getByLabelText("State"), "27");
    await userEvent.click(screen.getByLabelText("Main address"));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));

    const pin = await screen.findByLabelText("PIN code");
    await waitFor(() => expect(pin).toHaveFocus());
    expect(pin).toHaveAccessibleDescription("Enter a 6-digit PIN code.");
    expect(pin).toHaveValue("12");
    expect(screen.getByLabelText("City")).toHaveValue("Pune");
    expect(screen.getByLabelText("State")).toHaveValue("27");
    expect(screen.getByLabelText("Main address")).toBeChecked();
    expect(screen.getByRole("status")).toHaveTextContent("Some details need correcting.");
  });

  it("cannot be sent twice while it is working", async () => {
    let finish = () => {};
    const action = vi.fn<FormAction>(() => new Promise((resolve) => (finish = () => resolve({ ok: true, message: "Saved." }))));
    render(<ActionForm action={action} submitLabel="Save" />);
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    const button = await screen.findByRole("button", { name: "Please wait" });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(action).toHaveBeenCalledTimes(1);
    finish();
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
  });
});

describe("form results", () => {
  it("never sends passwords, codes or link tokens back to the page", () => {
    const form = formOf({ email: "a@b.in", password: "x", currentPassword: "x", code: "123456", token: "t", stateCode: "27", pincode: "411001" });
    expect(typedValues(form)).toEqual({ email: "a@b.in", stateCode: "27", pincode: "411001" });
  });

  it("explains API errors, and hides unexpected ones", async () => {
    const form = formOf({ email: "a@b.in" });
    const refused = await submit(form, failure(400, { code: "VALIDATION_FAILED", message: "Check this.", fields: [{ path: "email", message: "Wrong." }] }), "Done");
    expect(refused).toMatchObject({ message: "Check this.", fields: { email: "Wrong." }, values: { email: "a@b.in" } });
    const broken = await submit(form, async () => ({ error: "<html>", response: new Response(null, { status: 502 }) }), "Done");
    expect(broken.message).toBe("Something went wrong. Please try again.");
    const offline = await submit(form, () => Promise.reject(new Error("ECONNREFUSED 10.0.0.1")), "Done");
    expect(offline.message).toBe("The server could not be reached. Please try again.");
  });
});

describe("login cookies", () => {
  it("keeps the protection flags set by the API", () => {
    expect(parseSetCookie("__Host-healtheasy_customer=abc; Max-Age=60; Path=/; HttpOnly; Secure; SameSite=Lax")).toEqual({
      name: "__Host-healtheasy_customer",
      value: "abc",
      options: { path: "/", httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 },
    });
    expect(parseSetCookie("healtheasy_customer=; Path=/; Expires=Thu, 01 Jan 1970 00:00:00 GMT")?.options.maxAge).toBe(0);
  });
});

describe("content security policy", () => {
  it("allows only scripts with the one-time number in production", () => {
    const policy = contentSecurityPolicy("abc", false);
    expect(policy).toContain("script-src 'self' 'nonce-abc' 'strict-dynamic';");
    expect(policy).not.toContain("unsafe");
  });
});

describe("deviceName", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Safari/537.36 Edg/140.0", "Edge on Windows"],
    ["Mozilla/5.0 (Linux; Android 15) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0 Mobile Safari/537.36", "Chrome on Android"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Safari on iPhone or iPad"],
    [null, "Unknown device"],
  ])("names %s", (agent, expected) => {
    expect(deviceName(agent)).toBe(expected);
  });
});
