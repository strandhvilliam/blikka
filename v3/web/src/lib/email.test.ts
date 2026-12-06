import { expect, test } from "bun:test";
import { EMAIL_MAX_LENGTH, isValidEmail } from "./email.ts";

test("accepts standard email addresses, including trimmed and subaddressed ones", () => {
  for (const valid of [
    "a@b.se",
    "ada@example.com",
    "  ada@example.com  ",
    "anna.andersson+photo@gmail.com",
    "user_name-1@sub.domain.co.uk",
    "user@123.se",
    "user@xn--mller-kva.de",
    "user@example.xn--p1ai",
    `${"a".repeat(EMAIL_MAX_LENGTH - 5)}@b.se`,
  ]) {
    expect(isValidEmail(valid)).toBe(true);
  }
});

test("rejects common phone typos and malformed addresses", () => {
  for (const invalid of [
    "",
    "   ",
    "anna",
    "anna@",
    "@gmail.com",
    "anna@gmail",
    "anna@gmail,com",
    "anna,b@gmail.com",
    "anna @gmail.com",
    "anna@ gmail.com",
    "anna@gmail. com",
    "anna@gmail.",
    "anna@.gmail.com",
    "anna@gmail..com",
    "anna@gmail.c",
    "anna@-gmail.com",
    "anna@gmail-.com",
    ".anna@gmail.com",
    "anna.@gmail.com",
    "anna..b@gmail.com",
    "a@b@c.com",
    `${"a".repeat(EMAIL_MAX_LENGTH - 4)}@b.se`,
  ]) {
    expect(isValidEmail(invalid)).toBe(false);
  }
});
