import { expect, test } from "bun:test";
import { fullName, splitName } from "./names.ts";

test("one name splits at its last space, and without one it is all first name", () => {
  expect(splitName("Anna Maria Berg")).toEqual({ first_name: "Anna Maria", last_name: "Berg" });
  expect(splitName(" Ada Lovelace ")).toEqual({ first_name: "Ada", last_name: "Lovelace" });
  expect(splitName("Cher")).toEqual({ first_name: "Cher", last_name: "" });
});

test("a full name joins first and last, without a trailing space when the last is empty", () => {
  expect(fullName({ first_name: "Ada", last_name: "Lovelace" })).toBe("Ada Lovelace");
  expect(fullName({ first_name: "Cher", last_name: "" })).toBe("Cher");
});
