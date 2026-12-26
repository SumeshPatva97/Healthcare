import { describe, expect, it } from "vitest";
import { financialYear } from "../../src/modules/invoices/issue.js";
import { csvCell } from "../../src/modules/invoices/admin-routes.js";
import { addUp, shareOut, shippingFor, splitTax, taxOn, valueOfUnits } from "../../src/modules/orders/money.js";

describe("GST amounts", () => {
  it("takes the tax out of a retail price and adds it to a business price", () => {
    expect(taxOn(118_00, 1800, true)).toEqual({ taxablePaise: 100_00, taxPaise: 18_00, totalPaise: 118_00 });
    expect(taxOn(100_00, 1800, false)).toEqual({ taxablePaise: 100_00, taxPaise: 18_00, totalPaise: 118_00 });
  });
  it("always splits into two equal halves and never changes what a retail buyer pays", () => {
    for (let amount = 1; amount < 3000; amount += 7) {
      for (const rate of [0, 500, 1200, 1800, 2800]) {
        const { taxPaise, totalPaise, taxablePaise } = taxOn(amount, rate, true);
        const { cgstPaise, sgstPaise } = splitTax(taxPaise, false);
        expect(Number.isInteger(cgstPaise)).toBe(true);
        expect(cgstPaise + sgstPaise).toBe(taxPaise);
        expect(totalPaise).toBe(amount);
        expect(taxablePaise).toBeGreaterThanOrEqual(0);
      }
    }
  });
  it("uses only IGST between states", () => {
    expect(splitTax(18_00, true)).toEqual({ cgstPaise: 0, sgstPaise: 0, igstPaise: 18_00 });
    expect(splitTax(18_00, false)).toEqual({ cgstPaise: 9_00, sgstPaise: 9_00, igstPaise: 0 });
  });
});

describe("dividing amounts", () => {
  it("loses nothing and gives no part more than its weight", () => {
    for (const [amount, weights] of [[100, [333, 333, 334]], [1, [5, 5]], [999, [1, 1, 998]], [0, [3, 4]], [7, [0, 7]]] as [number, number[]][]) {
      const parts = shareOut(amount, weights);
      expect(parts.reduce((sum, part) => sum + part, 0)).toBe(amount);
      parts.forEach((part, index) => expect(part).toBeLessThanOrEqual(weights[index]!));
    }
  });
  it("gives back exactly the total when units are returned one by one", () => {
    const item = { totalPaise: 100_01, quantity: 3 };
    expect([0, 1, 2].reduce((sum, from) => sum + valueOfUnits(item, from, 1), 0)).toBe(100_01);
  });
});

describe("order total", () => {
  it("adds up items, coupon and delivery", () => {
    const order = addUp({ lines: [{ unitPricePaise: 100_00, quantity: 2, taxRate: 500 }, { unitPricePaise: 50_00, quantity: 1, taxRate: 1800 }], couponPaise: 25_00, shippingPaise: 60_00, taxIncluded: true });
    expect(order.subtotalPaise).toBe(250_00);
    expect(order.totalPaise).toBe(285_00);
    expect(order.items.map(({ couponPaise }) => couponPaise)).toEqual([20_00, 5_00]);
    expect(order.shippingTaxRate).toBe(1800);
  });
  it("charges delivery by the owner's rules", () => {
    const rules = { retailShippingPaise: 60_00, freeShippingFromPaise: 999_00, businessShippingBasePaise: 100_00, businessShippingPerKgPaise: 20_00 };
    const retail = (goodsPaise: number) => shippingFor(rules, { business: false, goodsPaise, weightGrams: 5000 });
    expect([retail(998_99), retail(999_00)]).toEqual([60_00, 0]);
    const business = (weightGrams: number) => shippingFor(rules, { business: true, goodsPaise: 999_999, weightGrams });
    expect([business(500), business(1000), business(1001), business(3000)]).toEqual([100_00, 100_00, 120_00, 140_00]);
  });
});

it("starts the financial year in April", () => {
  expect(financialYear(new Date("2027-03-31"))).toBe("26-27");
  expect(financialYear(new Date("2027-04-01"))).toBe("27-28");
  expect(financialYear(new Date("2099-12-01"))).toBe("99-00");
});

it("stops a name from becoming a formula in the export", () => {
  expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
  expect(csvCell('Whey, "1 kg"')).toBe('"Whey, ""1 kg"""');
  expect(csvCell(-5)).toBe("-5");
});
