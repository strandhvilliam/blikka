import { expect, test } from "bun:test";
import { formatReference, parseReference } from "./reference.ts";

test("a number reads with the event's prefix and a dash, padded to its digits, or plain without either", () => {
  expect(formatReference({ reference_prefix: "SW", reference_digits: null }, 142)).toBe("SW-142");
  expect(formatReference({ reference_prefix: null, reference_digits: null }, 142)).toBe("142");
  expect(formatReference({ reference_prefix: "SW", reference_digits: 4 }, 42)).toBe("SW-0042");
  expect(formatReference({ reference_prefix: null, reference_digits: 3 }, 7)).toBe("007");
  expect(formatReference({ reference_prefix: null, reference_digits: 3 }, 12345)).toBe("12345");
});

test("typed numbers read the same whatever the case, spacing, dash or leading zeros", () => {
  for (const typed of ["SW-142", "sw-142", "sw142", " SW 142 ", "SW-0142", "0142", "142"]) {
    expect(parseReference("SW", typed)).toBe(142);
  }

  expect(parseReference(null, "0042")).toBe(42);
});

test("another prefix, words, zero and numbers out of range aren't participant numbers", () => {
  expect(parseReference("SW", "PAR-142")).toBeNull();
  expect(parseReference(null, "SW-142")).toBeNull();
  expect(parseReference("SW", "SW-")).toBeNull();
  expect(parseReference("SW", "")).toBeNull();
  expect(parseReference(null, "ada")).toBeNull();
  expect(parseReference(null, "0")).toBeNull();
  expect(parseReference(null, "12.5")).toBeNull();
  expect(parseReference(null, "-3")).toBeNull();
  expect(parseReference(null, "1000000000")).toBeNull();
  expect(parseReference(null, "999999999")).toBe(999_999_999);
});
