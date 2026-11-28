import { expect, test } from "bun:test";
import { setupDirection, setupFocus, setupProgress, stepAfter } from "./setup.logic.ts";

test("until the branching answers are in, the total counts the longest path", () => {
  expect(setupProgress("name", { topics: 0, order: "all" })).toMatchObject({ index: 0, total: 8, previous: undefined });
  expect(setupProgress("topics", { topics: 1, order: "all" })).toMatchObject({ index: 1, total: 8, previous: "name" });
  expect(setupProgress("order", { topics: 3, order: "all" })).toMatchObject({ index: 2, total: 8 });
});

test("after the branching answers, the total is the path taken", () => {
  expect(setupProgress("divisions", { topics: 1, order: "all" })).toMatchObject({
    index: 2,
    total: 5,
    previous: "topics",
    last: false,
  });

  expect(setupProgress("window", { topics: 3, order: "sequence" })).toMatchObject({ index: 7, total: 8, last: true });
});

test("the next step follows what was just answered, not what was saved before", () => {
  expect(stepAfter("topics", { topics: 1, order: "all" })).toBe("divisions");
  expect(stepAfter("topics", { topics: 3, order: "all" })).toBe("order");
  expect(stepAfter("order", { topics: 3, order: "sequence" })).toBe("time-limit");
  expect(stepAfter("order", { topics: 3, order: "separately" })).toBe("topic-times");
  expect(stepAfter("order", { topics: 3, order: "all" })).toBe("classes");
  expect(stepAfter("window", { topics: 3, order: "all" })).toBeUndefined();
});

test("opened from the overview, the setup ends when the next step is in another part", () => {
  expect(stepAfter("topics", { topics: 3, order: "all" }, "overview")).toBe("order");
  expect(stepAfter("order", { topics: 3, order: "all" }, "overview")).toBeUndefined();
  expect(stepAfter("name", { topics: 3, order: "all" }, "overview")).toBeUndefined();
  expect(stepAfter("classes", { topics: 3, order: "all" }, "overview")).toBe("divisions");
  expect(stepAfter("numbers", { topics: 3, order: "all" }, "overview")).toBeUndefined();
});

test("the frame slides back only to a step before the one it came from", () => {
  const saved = { topics: 3, order: "all" } as const;

  expect(setupDirection("order", "topics", saved)).toBe("back");
  expect(setupDirection("topics", "order", saved)).toBe("forward");
  expect(setupDirection("nowhere", "topics", saved)).toBe("forward");
});

test("each question lights up its part of the preview", () => {
  expect(setupFocus("name")).toBe("name");
  expect(setupFocus("time-limit")).toBe("topics");
  expect(setupFocus("numbers")).toBe("registration");
  expect(setupFocus("window")).toBe("submissions");
});
