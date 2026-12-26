import { expect, it } from "vitest";
import { createAnswerMemory } from "../../src/lib/answer-memory.js";

it("asks once for people who come together or shortly after, and again when the time is over", async () => {
  let [time, asked] = [0, 0];
  const memory = createAnswerMemory({ seconds: 10, most: 100 }, () => time);
  const ask = () => memory("a", async () => ++asked);
  expect(await Promise.all([ask(), ask()])).toEqual([1, 1]);
  time = 9_999;
  expect(await ask()).toBe(1);
  time = 10_000;
  expect(await ask()).toBe(2);
});

it("forgets failures, and the oldest answers when it is full", async () => {
  let asked = 0;
  const memory = createAnswerMemory({ seconds: 10, most: 2 });
  await expect(memory("a", () => Promise.reject(new Error("down")))).rejects.toThrow("down");
  const ask = (question: string) => memory(question, async () => ++asked);
  expect([await ask("a"), await ask("b"), await ask("c"), await ask("b"), await ask("a")]).toEqual([1, 2, 3, 2, 4]);
});
