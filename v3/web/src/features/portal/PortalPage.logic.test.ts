import { expect, test } from "bun:test";
import type { Ballot } from "@/api/ballots.ts";
import {
  eventMonthYear,
  openPortalBallots,
  portalSummary,
  splitPortalEvents,
  userInitials,
} from "./PortalPage.logic.ts";

const now = new Date("2026-11-29T18:00:00.000Z");

const event = (id: string, opens_at: string | null, closes_at: string | null) => ({
  id,
  opens_at,
  closes_at,
});

const ballot = (overrides: Partial<Ballot> = {}): Ballot => ({
  id: "b1",
  round_id: "r1",
  name: "Participant vote",
  status: "open",
  target: "photo",
  scope: "all",
  voters: "participants",
  shortlist_size: 3,
  ranking: "none",
  topic_id: null,
  topic_name: null,
  topic_position: null,
  class_id: null,
  class_name: null,
  division_id: null,
  division_name: null,
  opened_at: "2026-11-29T16:00:00.000Z",
  closes_at: "2026-11-29T20:00:00.000Z",
  closed_at: null,
  competition_id: "c1",
  competition_name: "Autumn Marathon",
  time_zone: "Europe/Stockholm",
  votes: 0,
  submitted_at: null,
  ineligible_reason: null,
  ...overrides,
});

test("splitPortalEvents puts live events ahead of upcoming ones, and closed events in past", () => {
  const split = splitPortalEvents(
    [
      event("finished-first", "2026-11-01T10:00:00.000Z", "2026-11-01T18:00:00.000Z"),
      event("waiting", "2026-12-01T10:00:00.000Z", "2026-12-01T18:00:00.000Z"),
      event("open", "2026-11-29T10:00:00.000Z", "2026-11-29T22:00:00.000Z"),
      event("finished-second", "2026-10-01T10:00:00.000Z", "2026-10-01T18:00:00.000Z"),
      event("no-close", "2026-11-29T10:00:00.000Z", null),
    ],
    now,
  );

  expect(split.active.map((item) => item.id)).toEqual(["open", "no-close", "waiting"]);
  expect(split.past.map((item) => item.id)).toEqual(["finished-first", "finished-second"]);
});

test("openPortalBallots keeps only open, unsubmitted ballots belonging to a listed event", () => {
  const events = [
    { competition_id: "c1", slug: "autumn", organization: { name: "Södermalms Fotoklubb", avatar_url: null } },
    { competition_id: "c2", slug: "winter", organization: { name: "Nordic Photo", avatar_url: null } },
  ];

  const ballots = [
    ballot({ id: "open-unsubmitted", competition_id: "c1" }),
    ballot({ id: "open-submitted", competition_id: "c1", submitted_at: "2026-11-29T17:00:00.000Z" }),
    ballot({ id: "closed", competition_id: "c2", status: "closed", closes_at: "2026-11-29T17:00:00.000Z" }),
    ballot({ id: "draft", competition_id: "c2", status: "draft", opened_at: null }),
    ballot({ id: "unknown-event", competition_id: "c999" }),
  ];

  expect(openPortalBallots(ballots, events, now)).toEqual([
    {
      ballot: ballots[0]!,
      slug: "autumn",
      organizationName: "Södermalms Fotoklubb",
    },
  ]);
});

test("eventMonthYear formats closes_at or opens_at in the event time zone, or returns null", () => {
  expect(
    eventMonthYear(
      { opens_at: "2026-08-15T10:00:00.000Z", closes_at: "2026-08-15T18:00:00.000Z", time_zone: "Europe/Stockholm" },
      "en",
    ),
  ).toBe("Aug 2026");

  expect(
    eventMonthYear({ opens_at: "2026-02-10T10:00:00.000Z", closes_at: null, time_zone: "Europe/Stockholm" }, "en"),
  ).toBe("Feb 2026");

  expect(eventMonthYear({ opens_at: null, closes_at: null, time_zone: "Europe/Stockholm" }, "en")).toBeNull();
});

test("portalSummary aggregates photos, clubs sorted by event count, and earliest member date", () => {
  const summary = portalSummary(
    [
      {
        organization: { name: "Södermalms Fotoklubb", avatar_url: null },
        submission_count: 1,
        opens_at: "2026-11-10T10:00:00.000Z",
        closes_at: null,
        time_zone: "Europe/Stockholm",
      },
      {
        organization: { name: "Nordic Photo", avatar_url: null },
        submission_count: 4,
        opens_at: "2026-06-05T10:00:00.000Z",
        closes_at: "2026-06-06T18:00:00.000Z",
        time_zone: "Europe/Stockholm",
      },
      {
        organization: { name: "Nordic Photo", avatar_url: null },
        submission_count: 3,
        opens_at: null,
        closes_at: "2026-09-01T18:00:00.000Z",
        time_zone: "Europe/Stockholm",
      },
    ],
    "en",
  );

  expect(summary).toEqual({
    totalPhotos: 8,
    totalEvents: 3,
    clubs: [
      { name: "Nordic Photo", events: 2, photos: 7 },
      { name: "Södermalms Fotoklubb", events: 1, photos: 1 },
    ],
    sinceLabel: "Jun 2026",
  });
});

test("userInitials uses first and last initials for full names and falls back for single names or emails", () => {
  expect(userInitials({ name: "Anders Andersson", email: "you@example.com" })).toBe("AA");
  expect(userInitials({ name: "Anna Maria Lind", email: "anna@example.com" })).toBe("AL");
  expect(userInitials({ name: "Anders", email: "you@example.com" })).toBe("A");
  expect(userInitials({ name: "", email: "you@example.com" })).toBe("Y");
  expect(userInitials({ name: "you@example.com", email: "you@example.com" })).toBe("Y");
});
