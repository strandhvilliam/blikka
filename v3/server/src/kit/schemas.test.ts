import { expect, test } from "bun:test";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { Email } from "./schemas.ts";

const decodeEmail = Schema.decodeUnknownOption(Email);

test("Email accepts valid addresses and trims whitespace", () => {
  expect(decodeEmail("  ada@example.com  ")).toEqual(Option.some("ada@example.com"));
  expect(decodeEmail("a@b.se")).toEqual(Option.some("a@b.se"));
  expect(decodeEmail("anna.andersson+photo@sub.domain.co.uk")).toEqual(
    Option.some("anna.andersson+photo@sub.domain.co.uk"),
  );
  expect(decodeEmail("user@xn--mller-kva.de")).toEqual(Option.some("user@xn--mller-kva.de"));
});

test("Email rejects phone typos and malformed addresses", () => {
  for (const invalid of [
    "",
    "anna",
    "anna@",
    "@gmail.com",
    "anna@gmail",
    "anna@gmail,com",
    "anna @gmail.com",
    "anna@gmail.",
    "anna@.gmail.com",
    "anna@gmail..com",
    "anna@gmail.c",
    `${"a".repeat(250)}@b.se`,
  ]) {
    expect(decodeEmail(invalid)).toEqual(Option.none());
  }
});
