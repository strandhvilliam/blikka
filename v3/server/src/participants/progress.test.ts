import { expect, test } from "bun:test";
import { statusOf } from "./ProgressService.ts";
import { parseReference } from "./service.ts";

const registered = new Date("2026-12-01T09:00:00Z");

test("a participant's status follows their topics, and missing one still finishes", () => {
  expect(statusOf(null, ["done"])).toBe("not_registered");
  expect(statusOf(registered, ["open", "locked"])).toBe("not_started");
  expect(statusOf(registered, ["missed", "missed"])).toBe("not_started");
  expect(statusOf(registered, ["done", "open"])).toBe("working");
  expect(statusOf(registered, ["done", "missed", "locked"])).toBe("working");
  expect(statusOf(registered, ["done", "missed"])).toBe("finished");
});

test("a typed number reads with or without the prefix, the dash and leading zeros", () => {
  expect(parseReference("SW", "sw-0042")).toBe(42);
  expect(parseReference("SW", " 42 ")).toBe(42);
  expect(parseReference("SW", "AB-42")).toBeNull();
  expect(parseReference(null, "Bea")).toBeNull();
});
