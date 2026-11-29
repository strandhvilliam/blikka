import { expect, test } from "bun:test";
import { formatWindow, fromWallClock, stamp, toWallClock } from "./timeZone.ts";

test("a wall clock reads as day, month and time", () => {
  expect(stamp("2026-11-21T10:05")).toBe("21 NOV 10:05");
  expect(stamp("2027-01-02T00:00")).toBe("02 JAN 00:00");
});

test("a wall-clock time in a zone round-trips through its instant", () => {
  const instant = fromWallClock("2026-12-01T09:00", "Europe/Stockholm");
  expect(instant.toISOString()).toBe("2026-12-01T08:00:00.000Z");
  expect(toWallClock(instant, "Europe/Stockholm")).toBe("2026-12-01T09:00");
  expect(toWallClock(instant, "America/New_York")).toBe("2026-12-01T03:00");
});

test("times on either side of a DST change use that side's offset", () => {
  expect(fromWallClock("2026-03-29T01:30", "Europe/Stockholm").toISOString()).toBe("2026-03-29T00:30:00.000Z");
  expect(fromWallClock("2026-03-29T03:30", "Europe/Stockholm").toISOString()).toBe("2026-03-29T01:30:00.000Z");
  expect(fromWallClock("2026-10-25T12:00", "Europe/Stockholm").toISOString()).toBe("2026-10-25T11:00:00.000Z");
});

test("a window reads by day in the competition's zone", () => {
  const at = (iso: string) => new Date(iso);
  const zone = "Europe/Stockholm";

  expect(formatWindow(null, null, zone)).toBe("No date yet");
  expect(formatWindow(at("2026-11-11T23:00:00Z"), null, zone)).toBe("From 12 Nov 2026");
  expect(formatWindow(null, at("2026-11-18T23:00:00Z"), zone)).toBe("Until 19 Nov 2026");
  expect(formatWindow(at("2026-11-11T23:00:00Z"), at("2026-11-18T23:00:00Z"), zone)).toBe("12 Nov → 19 Nov 2026");
  expect(formatWindow(at("2026-12-30T10:00:00Z"), at("2027-01-02T10:00:00Z"), zone)).toBe("30 Dec 2026 → 2 Jan 2027");
  expect(formatWindow(at("2026-05-23T08:00:00Z"), at("2026-05-23T18:00:00Z"), zone)).toBe("23 May 2026");
});

test("a window under its year's heading leaves that year off the end", () => {
  const zone = "Europe/Stockholm";
  const at = (iso: string) => new Date(iso);
  expect(formatWindow(at("2026-11-11T23:00:00Z"), at("2026-11-18T23:00:00Z"), zone, "2026")).toBe("12 Nov → 19 Nov");
  expect(formatWindow(at("2026-12-30T10:00:00Z"), at("2027-01-02T10:00:00Z"), zone, "2027")).toBe(
    "30 Dec 2026 → 2 Jan",
  );
  expect(formatWindow(at("2026-05-23T08:00:00Z"), at("2026-05-23T18:00:00Z"), zone, "2025")).toBe("23 May 2026");
});
