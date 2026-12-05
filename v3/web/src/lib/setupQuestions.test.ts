import { expect, test } from "bun:test";
import { setupQuestions } from "./setupQuestions.ts";

test("one topic skips how they open, the time limit and classes, but still asks for divisions", () => {
  expect(setupQuestions({ topics: 1, order: "all" })).toEqual([
    "name",
    "topics",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
  expect(setupQuestions({ topics: 1, order: "sequence" })).toEqual([
    "name",
    "topics",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
  expect(setupQuestions({ topics: 1, order: "separately" })).toEqual([
    "name",
    "topics",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
});

test("several topics ask how they open, and only one at a time asks for a time limit", () => {
  expect(setupQuestions({ topics: 3, order: "all" })).toEqual([
    "name",
    "topics",
    "order",
    "classes",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
  expect(setupQuestions({ topics: 3, order: "sequence" })).toEqual([
    "name",
    "topics",
    "order",
    "time-limit",
    "classes",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
});

test("topics on a schedule get their own times, and classes, divisions and participant numbers come before the window", () => {
  expect(setupQuestions({ topics: 3, order: "separately" })).toEqual([
    "name",
    "topics",
    "order",
    "topic-times",
    "classes",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
});

test("by-camera asks only for the theme, submission window and summary", () => {
  expect(setupQuestions({ topics: 1, order: "all" }, "by-camera")).toEqual(["name", "window", "summary"]);
});

test("marathon skips topic ordering and keeps classes when more than one topic is planned", () => {
  expect(setupQuestions({ topics: 0, order: "all" }, "marathon")).toEqual([
    "name",
    "topics",
    "classes",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
  expect(setupQuestions({ topics: 24, order: "all" }, "marathon")).toEqual([
    "name",
    "topics",
    "classes",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
  expect(setupQuestions({ topics: 1, order: "all" }, "marathon")).toEqual([
    "name",
    "topics",
    "divisions",
    "numbers",
    "window",
    "summary",
  ]);
});
