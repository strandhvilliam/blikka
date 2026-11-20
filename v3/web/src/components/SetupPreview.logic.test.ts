import { expect, test } from "bun:test";
import { duration, stamp } from "./SetupPreview.logic.ts";

test("a wall clock reads as day, month and time", () => {
  expect(stamp("2026-11-21T10:05")).toBe("21 NOV 10:05");
  expect(stamp("2027-01-02T00:00")).toBe("02 JAN 00:00");
});

test("minutes read in hours once they reach one", () => {
  expect(duration(45)).toBe("45 min");
  expect(duration(120)).toBe("2 h");
  expect(duration(90)).toBe("1 h 30 min");
});
