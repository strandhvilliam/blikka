import { expect, test } from "bun:test";
import { setupDirection, setupProgress, stepAfter } from "./setup.logic.ts";

test("until the branching answers are in, the total counts the longest path", () => {
  expect(setupProgress("name", { topics: 0, order: "all" })).toMatchObject({ index: 0, total: 9, previous: undefined });
  expect(setupProgress("topics", { topics: 1, order: "all" })).toMatchObject({ index: 1, total: 9, previous: "name" });
  expect(setupProgress("order", { topics: 3, order: "all" })).toMatchObject({ index: 2, total: 9 });
});

test("after the branching answers, the total is the path taken", () => {
  expect(setupProgress("divisions", { topics: 1, order: "all" })).toMatchObject({
    index: 2,
    total: 6,
    previous: "topics",
    last: false,
  });

  expect(setupProgress("summary", { topics: 3, order: "sequence" })).toMatchObject({ index: 8, total: 9, last: true });
});

test("templates trim the setup to the steps that apply", () => {
  expect(setupProgress("name", { topics: 1, order: "all" }, "by-camera")).toMatchObject({
    index: 0,
    total: 3,
    last: false,
  });
  expect(stepAfter("name", { topics: 1, order: "all" }, undefined, "by-camera")).toBe("window");
  expect(setupProgress("window", { topics: 1, order: "all" }, "by-camera")).toMatchObject({
    index: 1,
    total: 3,
    previous: "name",
    last: false,
  });
  expect(stepAfter("window", { topics: 1, order: "all" }, undefined, "by-camera")).toBe("summary");
  expect(setupProgress("summary", { topics: 1, order: "all" }, "by-camera")).toMatchObject({
    index: 2,
    total: 3,
    previous: "window",
    last: true,
  });

  expect(setupProgress("topics", { topics: 0, order: "all" }, "marathon")).toMatchObject({
    index: 1,
    total: 7,
    previous: "name",
    last: false,
  });
  expect(stepAfter("topics", { topics: 8, order: "all" }, undefined, "marathon")).toBe("classes");
  expect(stepAfter("topics", { topics: 1, order: "all" }, undefined, "marathon")).toBe("divisions");
});

test("the next step follows what was just answered, not what was saved before", () => {
  expect(stepAfter("topics", { topics: 1, order: "all" })).toBe("divisions");
  expect(stepAfter("topics", { topics: 3, order: "all" })).toBe("order");
  expect(stepAfter("order", { topics: 3, order: "sequence" })).toBe("time-limit");
  expect(stepAfter("order", { topics: 3, order: "separately" })).toBe("topic-times");
  expect(stepAfter("order", { topics: 3, order: "all" })).toBe("classes");
  expect(stepAfter("window", { topics: 3, order: "all" })).toBe("summary");
  expect(stepAfter("summary", { topics: 3, order: "all" })).toBeUndefined();
});

test("opened from the overview, the setup ends when the next step is in another part", () => {
  expect(stepAfter("topics", { topics: 3, order: "all" }, "overview")).toBe("order");
  expect(stepAfter("order", { topics: 3, order: "all" }, "overview")).toBeUndefined();
  expect(stepAfter("name", { topics: 3, order: "all" }, "overview")).toBeUndefined();
  expect(stepAfter("classes", { topics: 3, order: "all" }, "overview")).toBe("divisions");
  expect(stepAfter("numbers", { topics: 3, order: "all" }, "overview")).toBeUndefined();
  expect(stepAfter("window", { topics: 3, order: "all" }, "overview")).toBeUndefined();
});

test("the frame slides back only to a step before the one it came from", () => {
  const saved = { topics: 3, order: "all" } as const;

  expect(setupDirection("order", "topics", saved)).toBe("back");
  expect(setupDirection("topics", "order", saved)).toBe("forward");
  expect(setupDirection("nowhere", "topics", saved)).toBe("forward");
});
