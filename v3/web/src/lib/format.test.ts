import { expect, test } from "bun:test";
import { duration, plural, position } from "./format.ts";

test("position pads single digits", () => {
  expect(position(1)).toBe("01");
  expect(position(12)).toBe("12");
});

test("plural chooses singular or plural", () => {
  expect(plural(1, "topic")).toBe("1 topic");
  expect(plural(3, "topic")).toBe("3 topics");
});

test("minutes read in hours once they reach one", () => {
  expect(duration(45)).toBe("45 min");
  expect(duration(120)).toBe("2 h");
  expect(duration(90)).toBe("1 h 30 min");
});
