import { expect, test } from "bun:test";
import { parsePortalSearch } from "./portalSearch.ts";

test("keeps an email query parameter that looks like an address", () => {
  expect(parsePortalSearch({ email: "alex@example.com" })).toEqual({ email: "alex@example.com" });
});

test("drops missing, non-email, and non-string query values", () => {
  expect(parsePortalSearch({})).toEqual({});
  expect(parsePortalSearch({ email: "" })).toEqual({});
  expect(parsePortalSearch({ email: "not-an-email" })).toEqual({});
  expect(parsePortalSearch({ email: 42 })).toEqual({});
  expect(parsePortalSearch({ email: true })).toEqual({});
  expect(parsePortalSearch({ email: null })).toEqual({});
});
