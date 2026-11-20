import { expect, test } from "bun:test";
import { setupQuestions } from "./setupQuestions.ts";

test("one topic skips how they open, the time limit and classes", () => {
  expect(setupQuestions({ topics: 1, order: "all" })).toEqual(["name", "topics", "window"]);
  expect(setupQuestions({ topics: 1, order: "sequence" })).toEqual(["name", "topics", "window"]);
  expect(setupQuestions({ topics: 1, order: "separately" })).toEqual(["name", "topics", "window"]);
});

test("several topics ask how they open, and only one at a time asks for a time limit", () => {
  expect(setupQuestions({ topics: 3, order: "all" })).toEqual(["name", "topics", "order", "classes", "window"]);
  expect(setupQuestions({ topics: 3, order: "sequence" })).toEqual([
    "name",
    "topics",
    "order",
    "time-limit",
    "classes",
    "window",
  ]);
});

test("topics on a schedule get their own times, and classes come before the window", () => {
  expect(setupQuestions({ topics: 3, order: "separately" })).toEqual([
    "name",
    "topics",
    "order",
    "topic-times",
    "classes",
    "window",
  ]);
});
