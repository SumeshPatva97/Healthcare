import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { addPhoto, removePhoto, sendReturn } from "@/app/orders/[id]/return/actions";
import { PhotoField } from "@/app/orders/[id]/return/photo-field";
import { ReturnForm } from "@/app/orders/[id]/return/return-form";
import { ActionForm } from "@/components/ui/action-form";
import type { FormAction } from "@/lib/api/form";
import type { StoreOrder, StoreReturn } from "@/lib/orders";

vi.mock("@/app/orders/[id]/return/actions", () => ({ addPhoto: vi.fn(), removePhoto: vi.fn(async () => {}), sendReturn: vi.fn() }));
vi.mock("@/app/orders/actions", () => ({ sendRefundDetails: vi.fn() }));

const holder = { id: "order-1", key: "secret" };
const photo = (name: string) => new File(["x"], name, { type: "image/jpeg" });

describe("PhotoField", () => {
  let sent: FormData | undefined;
  const action: FormAction = async (_state, form) => ((sent = form), { message: "Some details need correcting.", fields: { details: "Tell us more." } });
  const show = () => render(<ActionForm action={action} submitLabel="Send"><PhotoField holder={holder} /></ActionForm>);
  const submit = () => userEvent.click(screen.getByRole("button", { name: "Send" }));
  beforeEach(() => {
    sent = undefined;
    vi.mocked(addPhoto).mockReset();
  });

  it("adds photos one by one, keeps them after an error, and sends only the good ones", async () => {
    vi.mocked(addPhoto).mockResolvedValueOnce({ id: "a" }).mockResolvedValueOnce({ problem: "Use a JPEG or PNG photo." }).mockResolvedValueOnce({ id: "c" });
    show();
    await userEvent.upload(screen.getByLabelText("Photos"), [photo("one.jpg"), photo("two.jpg"), photo("three.jpg")]);
    expect(await screen.findAllByText("Added")).toHaveLength(2);
    expect(screen.getByText("Use a JPEG or PNG photo.")).toBeInTheDocument();
    await submit();
    await screen.findByText("Some details need correcting.");
    expect(sent!.get("photoIds")).toBe("a,c");
    expect(sent!.has("adding")).toBe(false);
    expect(screen.getAllByText("Added")).toHaveLength(2);

    await userEvent.click(screen.getByRole("button", { name: "Remove one.jpg" }));
    expect(removePhoto).toHaveBeenCalledWith(holder, "a");
    await submit();
    await waitFor(() => expect(sent!.get("photoIds")).toBe("c"));
  });

  it("says so while a photo is still on its way", async () => {
    let finish: (result: { id: string }) => void = () => {};
    vi.mocked(addPhoto).mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    show();
    await userEvent.upload(screen.getByLabelText("Photos"), photo("one.jpg"));
    await waitFor(() => expect(addPhoto).toHaveBeenCalled());
    await submit();
    await waitFor(() => expect(sent!.get("adding")).toBe("yes"));
    finish({ id: "a" });
    expect(await screen.findByText("Added")).toBeInTheDocument();
  });

  it("explains a lost connection", async () => {
    vi.mocked(addPhoto).mockRejectedValueOnce(new Error("offline"));
    show();
    await userEvent.upload(screen.getByLabelText("Photos"), photo("one.jpg"));
    expect(await screen.findByText(/Check your connection/)).toBeInTheDocument();
  });
});

describe("ReturnForm", () => {
  const item = (id: string, name: string, quantity: number) => ({ id, quantity, name: "1 kg", product: { name, slug: id } });
  const order = { id: "order-1", number: "HE-1", paymentMethod: "ONLINE", returnUntil: null, can: { return: true }, items: [item("a", "Whey", 3), item("b", "Oats", 1)] } as unknown as StoreOrder;
  const earlier = (status: string, itemId: string, quantity: number) => ({ status, items: [{ itemId, quantity, name: "" }] }) as unknown as StoreReturn;

  it("offers only units that are not in another return", () => {
    render(<ReturnForm order={order} returns={[earlier("REQUESTED", "a", 1), earlier("COMPLETED", "b", 1), earlier("REJECTED", "a", 2)]} />);
    expect(screen.getByLabelText("Whey, 1 kg")).toHaveAttribute("max", "2");
    expect(screen.queryByLabelText("Oats, 1 kg")).not.toBeInTheDocument();
    expect(screen.queryByLabelText("UPI ID")).not.toBeInTheDocument();
  });

  it("asks where to send money that did not come from an online payment", () => {
    render(<ReturnForm order={{ ...order, paymentMethod: "COD" }} returns={[]} accessKey="secret" />);
    expect(screen.getByLabelText("UPI ID")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Back to order/ })).toHaveAttribute("href", "/orders/order-1?key=secret");
  });

  it("moves to the units when none were entered", async () => {
    vi.mocked(sendReturn).mockResolvedValue({ message: "Enter how many units you want to return.", fields: { items: "Enter how many units you want to return." }, values: {} });
    render(<ReturnForm order={order} returns={[]} />);
    await userEvent.click(screen.getByRole("button", { name: "Send return request" }));
    await waitFor(() => expect(screen.getByLabelText("Whey, 1 kg")).toHaveFocus());
    expect(screen.getByRole("group", { name: "Units to return" })).toHaveAccessibleDescription("Enter how many units you want to return.");
  });

  it("has no form when nothing can be returned", () => {
    render(<ReturnForm order={{ ...order, can: { ...order.can, return: false } }} returns={[]} />);
    expect(screen.queryByRole("button")).not.toBeInTheDocument();
  });
});
