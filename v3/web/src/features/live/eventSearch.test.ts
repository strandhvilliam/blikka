import { expect, test } from "bun:test";
import { MAX_REFERENCE } from "@/lib/reference.ts";
import { parseEventNumberSearch } from "./eventSearch.ts";

test("accepts whole participant numbers in range", () => {
  expect(parseEventNumberSearch({ number: 1 })).toEqual({ number: 1 });
  expect(parseEventNumberSearch({ number: "42" })).toEqual({ number: 42 });
  expect(parseEventNumberSearch({ number: MAX_REFERENCE })).toEqual({ number: MAX_REFERENCE });
});

test("drops out-of-range, fractional, and non-numeric values", () => {
  expect(parseEventNumberSearch({})).toEqual({});
  expect(parseEventNumberSearch({ number: 0 })).toEqual({});
  expect(parseEventNumberSearch({ number: -5 })).toEqual({});
  expect(parseEventNumberSearch({ number: MAX_REFERENCE + 1 })).toEqual({});
  expect(parseEventNumberSearch({ number: 1.5 })).toEqual({});
  expect(parseEventNumberSearch({ number: "abc" })).toEqual({});
  expect(parseEventNumberSearch({ number: null })).toEqual({});
});
