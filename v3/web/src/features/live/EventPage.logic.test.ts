import { expect, test } from "bun:test";
import { eventWindow } from "./EventPage.logic.ts";

const stockholm = { zone: "Europe/Stockholm", now: new Date("2026-11-29T09:00:00Z") };

test("an event within one day shows its date once", () => {
  const when = eventWindow("2026-11-29T07:00:00Z", "2026-11-29T17:00:00Z", { ...stockholm, locale: "en" });

  expect(when.day).toBe("Sun 29 Nov · 08:00–18:00");
});

test("a span of days this year drops the weekday and the year", () => {
  const when = eventWindow("2026-11-29T08:27:00Z", "2026-12-12T05:00:00Z", { ...stockholm, locale: "en" });

  expect([when.opens, when.closes]).toEqual(["29 Nov, 09:27", "12 Dec, 06:00"]);
});

test("an event running into next year shows both years", () => {
  const when = eventWindow("2026-12-20T17:00:00Z", "2027-01-06T11:00:00Z", { ...stockholm, locale: "en" });

  expect([when.opens, when.closes]).toEqual(["20 Dec 2026, 18:00", "6 Jan 2027, 12:00"]);
});

test("Swedish writes the month without its full stop and no comma before the time", () => {
  const when = eventWindow("2026-11-29T08:27:00Z", "2026-12-12T05:00:00Z", { ...stockholm, locale: "sv" });

  expect([when.opens, when.closes]).toEqual(["29 nov 09:27", "12 dec 06:00"]);
});

test("an event with no closing keeps the opening's weekday", () => {
  const when = eventWindow("2026-11-29T07:00:00Z", null, { ...stockholm, locale: "sv" });

  expect(when).toEqual({ opens: "sön 29 nov 08:00", closes: undefined, zoneAbbr: "CET" });
});

test("times are in the event's zone, named by its abbreviation", () => {
  const when = eventWindow("2026-11-28T14:00:00Z", "2026-12-05T23:00:00Z", {
    zone: "America/New_York",
    now: stockholm.now,
    locale: "en",
  });

  expect(when).toEqual({ opens: "28 Nov, 09:00", closes: "5 Dec, 18:00", zoneAbbr: "GMT-5" });
});
