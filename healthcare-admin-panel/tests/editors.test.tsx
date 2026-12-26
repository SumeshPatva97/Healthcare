import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { BlockEditor } from "@/components/block-editor";
import { ActionForm } from "@/components/ui/action-form";
import { RowsField } from "@/components/ui/rows-field";
import { jsonFrom, timeFrom, toPaise, type FormState } from "@/lib/api/form";
import { timeText } from "@/lib/labels";
import { menuErrors, menuFrom, menuRows } from "@/lib/menu-text";

const form = (name: string, value: string) => {
  const data = new FormData();
  data.set(name, value);
  return data;
};

describe("amounts and times", () => {
  it.each([["1,299.5", 129950], ["0.07", 7], ["19.99", 1999], ["250", 25000], ["1,00,000", 10000000], ["499,50", NaN], ["12.345", NaN], ["-5", NaN], ["abc", NaN], ["", NaN]])("reads %s rupees", (text, paise) => {
    expect(toPaise(text)).toBe(paise);
  });

  it("treats times as Indian time in both directions", () => {
    expect(timeFrom(form("at", "2027-01-01T00:30"), "at")).toBe("2026-12-31T19:00:00.000Z");
    expect(timeText("2026-12-31T19:00:00.000Z")).toBe("2027-01-01T00:30");
  });
});

describe("menu rows", () => {
  const items = [{ label: "Shop", href: "/products", children: [{ label: "Whey", href: "/categories/whey" }] }, { label: "About", href: "/about-us", children: [] }];

  it("turns the tree into rows and back, with errors on the right row", () => {
    expect(menuFrom(menuRows(items))).toEqual(items);
    expect(menuErrors(items, { "items.0.children.0.href": "Check this.", "items.1.label": "Fill this in." })).toEqual({ "items.1.href": "Check this.", "items.2.label": "Fill this in." });
  });

  it("refuses a first row that belongs inside another", () => {
    expect(menuFrom([{ label: "A", href: "/a", inside: "yes" }])).toBeNull();
  });
});

describe("RowsField", () => {
  it("adds, reorders and removes rows, and sends what is shown", async () => {
    let sent: unknown;
    const action = async (_state: FormState, data: FormData): Promise<FormState> => {
      sent = jsonFrom(data, "rows");
      return { ok: true, message: "Saved." };
    };
    render(
      <ActionForm action={action} submitLabel="Save" keepValues>
        <RowsField name="rows" legend="Rows" addLabel="Add" columns={[{ key: "name", label: "Name" }]} rows={[{ name: "first" }, { name: "second" }]} />
      </ActionForm>,
    );
    await userEvent.click(screen.getByRole("button", { name: "Add" }));
    await userEvent.type(screen.getByRole("textbox", { name: /row 3/ }), "third");
    await userEvent.click(screen.getByRole("button", { name: "Move row 3 up" }));
    await userEvent.click(screen.getByRole("button", { name: "Remove row 1" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Saved.")).toBeInTheDocument();
    expect(sent).toEqual([{ name: "third" }, { name: "second" }]);
  });
});

describe("BlockEditor", () => {
  const empty = { images: [], products: [], categories: [] };

  it("adds, moves and sends sections, with an error beside its box", async () => {
    let sent: unknown;
    const action = async (_state: FormState, data: FormData): Promise<FormState> => {
      sent = jsonFrom(data, "blocks");
      return { message: "Check this.", fields: { "blocks.0.items.1": "Check the link." } };
    };
    render(
      <ActionForm action={action} submitLabel="Save" keepValues>
        <BlockEditor blocks={[{ type: "heading", text: "Hello", level: 2 }]} {...empty} />
      </ActionForm>,
    );
    await userEvent.selectOptions(screen.getByLabelText("New section"), "list");
    await userEvent.click(screen.getByRole("button", { name: "Add section" }));
    await userEvent.type(screen.getByLabelText("One item on each line"), "One\n\nTwo\n");
    await userEvent.click(screen.getByRole("button", { name: "Move section 2 up" }));
    await userEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByText("Check the link.")).toBeInTheDocument();
    expect(sent).toEqual([{ type: "list", items: ["One", "Two"], numbered: false }, { type: "heading", text: "Hello", level: 2 }]);
  });
});
