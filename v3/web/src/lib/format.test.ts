import { expect, test } from "bun:test";
import { duration, formatRelative, plural, position } from "./format.ts";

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

test("formatRelative formats elapsed time", () => {
  const now = new Date("2026-06-01T12:00:00.000Z");

  expect(formatRelative("2026-06-01T11:59:30.000Z", now)).toBe("just now");
  expect(formatRelative("2026-06-01T11:45:00.000Z", now)).toBe("15m ago");
  expect(formatRelative("2026-06-01T09:00:00.000Z", now)).toBe("3h ago");
  expect(formatRelative("2026-05-30T12:00:00.000Z", now)).toBe("2d ago");
});
