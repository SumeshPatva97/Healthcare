import { describe, expect, it } from "vitest";
import { compared } from "@/lib/figures";

describe("compared with the 30 days before", () => {
  it.each([
    [{ recent: 150, before: 100 }, /^50% more than/],
    [{ recent: 50, before: 100 }, /^50% less than/],
    [{ recent: 1001, before: 1000 }, /^Less than 1% more/],
    [{ recent: 7, before: 7 }, /^Same/],
    [{ recent: 7, before: 0 }, /^Nothing to compare/],
    // Net sales can be below zero after refunds, and a percentage of that means nothing.
    [{ recent: 7, before: -100 }, /^Nothing to compare/],
    [{ recent: -50, before: 100 }, /^150% less/],
  ])("%j", (figure, words) => expect(compared(figure)).toMatch(words));
});
