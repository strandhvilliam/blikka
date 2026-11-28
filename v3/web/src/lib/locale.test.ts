import { expect, test } from "bun:test";
import { pickLocale } from "./locale.ts";

test("the language someone picked wins over their browser's", () => {
  expect(pickLocale("sv", "en-GB,en;q=0.9")).toBe("sv");
  expect(pickLocale("en", "sv-SE")).toBe("en");
});

test("without a pick, the first browser language the website has", () => {
  expect(pickLocale(null, "sv-SE,sv;q=0.9,en;q=0.8")).toBe("sv");
  expect(pickLocale(null, "nb-NO,sv;q=0.8,en;q=0.6")).toBe("sv");
  expect(pickLocale(null, "de-DE,en;q=0.5")).toBe("en");
});

test("English when nothing matches, or the cookie holds something else", () => {
  expect(pickLocale(null, "")).toBe("en");
  expect(pickLocale(null, "fi-FI")).toBe("en");
  expect(pickLocale("xx", "sv")).toBe("sv");
});
