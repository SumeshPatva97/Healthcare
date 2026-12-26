import { describe, expect, it } from "vitest";
import { nextMonth } from "../../src/modules/grievances/grievances.js";
import { defaultText, PLACEHOLDERS, render, TEMPLATE_KEYS, TEMPLATES, textProblem, type Values } from "../../src/modules/notifications/templates.js";

const samples: Required<Values> = {
  number: "HE-7K3M-9QXD", name: "Asha Kulkarni", total: "Rs 12,34,567.50", amount: "Rs 12,34,567.50", link: "http://localhost:3000/orders/1", courier: "Blue Dart Express", tracking: "BD1234567890",
  reason: "Out of stock", bankDetails: "Account number: 1", payBy: "31 December 2026", returnDays: "7", validUntil: "31 December 2026", resolveBy: "31 December 2026",
};

describe("message texts", () => {
  it("fills in every standard text with only the values it may use", () => {
    for (const key of TEMPLATE_KEYS) {
      const values = Object.fromEntries(TEMPLATES[key].placeholders.map((name) => [name, samples[name]]));
      for (const channel of ["EMAIL", "SMS"] as const) {
        const text = defaultText(key, channel);
        if (!text) continue;
        for (const part of [text.subject ?? "", text.body]) {
          expect(textProblem(key, part), key).toBeNull();
          expect(render(part, values), key).not.toMatch(/\{\{|\}\}|not given/);
        }
        if (channel === "SMS") expect(render(text.body, values).length, key).toBeLessThanOrEqual(160);
      }
    }
    expect(Object.keys(samples)).toEqual(Object.keys(PLACEHOLDERS));
  });

  it("names placeholders that a message cannot use, and loose brackets", () => {
    expect(textProblem("order.confirmed", "{{number}} {{ total }}")).toBeNull();
    expect(textProblem("order.confirmed", "{{number}} {{bankDetails}} {{nmae}}")).toBe("This message cannot use {{bankDetails}}, {{nmae}}.");
    expect(textProblem("order.confirmed", "Order {{number}")).toMatch(/two brackets/);
  });

  it("does not fill in what a person typed, and says when a value is missing", () => {
    expect(render("{{name}}: {{reason}}", { name: "{{link}} $&", link: "secret" })).toBe("{{link}} $&: not given");
  });
});

it("gives one month to settle a complaint, also at the end of a long month", () => {
  expect(nextMonth(new Date("2027-01-31T10:00:00Z")).toISOString()).toBe("2027-02-28T10:00:00.000Z");
  expect(nextMonth(new Date("2026-12-15T10:00:00Z")).toISOString()).toBe("2027-01-15T10:00:00.000Z");
});
