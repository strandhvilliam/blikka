import { expect, test } from "bun:test";
import { setupQuestions } from "./setupQuestions.ts";

test("one topic skips how they open and the time limit", () => {
  expect(setupQuestions({ topics: 1, order: "all" })).toEqual(["name", "topics", "window"]);
  expect(setupQuestions({ topics: 1, order: "sequence" })).toEqual(["name", "topics", "window"]);
  expect(setupQuestions({ topics: 1, order: "separately" })).toEqual(["name", "topics", "window"]);
});

test("several topics ask how they open, and only one at a time asks for a time limit", () => {
  expect(setupQuestions({ topics: 3, order: "all" })).toEqual(["name", "topics", "order", "window"]);
  expect(setupQuestions({ topics: 3, order: "sequence" })).toEqual(["name", "topics", "order", "time-limit", "window"]);
});

test("topics on a schedule get their own times", () => {
  expect(setupQuestions({ topics: 3, order: "separately" })).toEqual([
    "name",
    "topics",
    "order",
    "topic-times",
    "window",
  ]);
});
