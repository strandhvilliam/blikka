import { expect, test } from "bun:test";
import { windowState } from "./window.ts";

const now = new Date("2026-06-01T12:00:00Z");
const before = "2026-06-01T10:00:00Z";
const after = "2026-06-01T14:00:00Z";

test("a window is not open until its opening has passed", () => {
  expect(windowState({ opens_at: null, closes_at: null }, now)).toBe("not-open");
  expect(windowState({ opens_at: after, closes_at: null }, now)).toBe("not-open");
});

test("a window is open from its opening until its closing, or for good without one", () => {
  expect(windowState({ opens_at: before, closes_at: null }, now)).toBe("open");
  expect(windowState({ opens_at: before, closes_at: after }, now)).toBe("open");
});

test("a window is closed once its closing has passed, also one that never opened", () => {
  expect(windowState({ opens_at: before, closes_at: before }, now)).toBe("closed");
  expect(windowState({ opens_at: null, closes_at: before }, now)).toBe("closed");
});
