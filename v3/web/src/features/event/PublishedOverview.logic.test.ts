import { describe, expect, it } from "bun:test";
import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { ParticipantList } from "@/api/participants.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import {
  computeTopicProgress,
  deriveEventStage,
  extendDeadline,
  segmentFill,
  segmentStatusCounts,
  summarizeOverview,
} from "./PublishedOverview.logic.ts";

const now = new Date("2026-06-14T12:00:00Z");
const stamp = "2026-06-01T08:00:00Z";

const baseCompetition: Competition = {
  id: "comp-1",
  organization_id: "org-1",
  slug: "sthlm",
  name: "Stockholm Fotomaraton",
  description: "",
  time_zone: "Europe/Stockholm",
  published_at: stamp,
  opens_at: "2026-06-14T08:00:00Z",
  closes_at: "2026-06-14T16:00:00Z",
  topics_in_sequence: false,
  minutes_per_topic: null,
  reference_prefix: "SW",
  reference_digits: 3,
  reference_mode: "assigned",
  validation_rules: [],
  contact_sheet_config: null,
  created_at: stamp,
  updated_at: stamp,
};

const makeTopic = (position: number, submissions: number, extra: Partial<Topic> = {}): Topic => ({
  id: `topic-${position}`,
  competition_id: baseCompetition.id,
  sponsor_id: null,
  name: `Topic ${position}`,
  position,
  opens_at: null,
  closes_at: null,
  submissions,
  created_at: stamp,
  updated_at: stamp,
  ...extra,
});

const makeRound = (id: string, opens_at: string | null, closes_at: string | null): Round => ({
  id,
  competition_id: baseCompetition.id,
  name: `Round ${id}`,
  position: 1,
  voters: "jury",
  status: opens_at === null ? "draft" : closes_at && new Date(closes_at) <= now ? "closed" : "open",
  target: "photo",
  scope: "all",
  shortlist_size: 3,
  ranking: "none",
  topic_id: null,
  class_id: null,
  division_id: null,
  source_round_id: null,
  opened_at: opens_at,
  closes_at,
  closed_at: closes_at && new Date(closes_at) <= now ? closes_at : null,
  entries: 20,
  eligible_voters: 2,
  voted: 2,
  jurors: [],
  created_at: stamp,
  updated_at: stamp,
});

const emptyParticipants = (statuses: ParticipantList["statuses"]): ParticipantList => ({
  items: [],
  pagination: { total_count: 0, max_page: 1 },
  statuses,
  validation_statuses: { none: 0, passed: 0, unverified: 0, flagged: 0 },
});

describe("deriveEventStage", () => {
  it("returns before when submissions have not opened yet", () => {
    const comp = { ...baseCompetition, opens_at: "2026-06-15T08:00:00Z", closes_at: "2026-06-15T16:00:00Z" };

    expect(deriveEventStage(comp, [], now)).toBe("before");
  });

  it("returns live while submissions are open even if a round is open", () => {
    const openRound = makeRound("1", "2026-06-14T10:00:00Z", null);

    expect(deriveEventStage(baseCompetition, [openRound], now)).toBe("live");
  });

  it("returns closed when submissions ended and no round has opened", () => {
    const comp = { ...baseCompetition, closes_at: "2026-06-14T10:00:00Z" };
    const draft = makeRound("1", null, null);

    expect(deriveEventStage(comp, [draft], now)).toBe("closed");
  });

  it("returns judging when a round is open or when a draft round waits after a closed one", () => {
    const comp = { ...baseCompetition, closes_at: "2026-06-14T10:00:00Z" };
    const open = makeRound("1", "2026-06-14T11:00:00Z", null);
    const closed = makeRound("2", "2026-06-14T10:30:00Z", "2026-06-14T11:30:00Z");
    const draft = makeRound("3", null, null);

    expect(deriveEventStage(comp, [open], now)).toBe("judging");
    expect(deriveEventStage(comp, [closed, draft], now)).toBe("judging");
  });

  it("returns after only when submissions and all rounds are closed", () => {
    const comp = { ...baseCompetition, closes_at: "2026-06-14T10:00:00Z" };
    const closed = makeRound("1", "2026-06-14T10:30:00Z", "2026-06-14T11:30:00Z");

    expect(deriveEventStage(comp, [closed], now)).toBe("after");
  });
});

describe("computeTopicProgress", () => {
  it("uses class ranges for per-topic eligibility when classes exist", () => {
    const classes: Class[] = [
      {
        id: "c-8h",
        competition_id: baseCompetition.id,
        name: "8 hours",
        description: "",
        first_position: 1,
        topic_count: 2,
        participants: 100,
        created_at: stamp,
        updated_at: stamp,
      },
      {
        id: "c-24h",
        competition_id: baseCompetition.id,
        name: "24 hours",
        description: "",
        first_position: 1,
        topic_count: 4,
        participants: 50,
        created_at: stamp,
        updated_at: stamp,
      },
    ];

    const topics = [makeTopic(1, 75), makeTopic(3, 25)];
    const progress = computeTopicProgress(topics, classes, 150, baseCompetition, now);

    expect(progress[0]?.eligible).toBe(150);
    expect(progress[0]?.pct).toBe(50);
    expect(progress[1]?.eligible).toBe(50);
    expect(progress[1]?.pct).toBe(50);
  });
});

describe("summarizeOverview", () => {
  it("tracks multiple simultaneously open topics and omits slowestTopic while any topic has 0 uploads", () => {
    const topics = [
      makeTopic(1, 20, { opens_at: "2026-06-14T08:00:00Z", closes_at: "2026-06-14T10:00:00Z" }),
      makeTopic(2, 12, { opens_at: "2026-06-14T10:00:00Z", closes_at: "2026-06-14T14:00:00Z" }),
      makeTopic(3, 8, { opens_at: "2026-06-14T10:00:00Z", closes_at: "2026-06-14T14:00:00Z" }),
      makeTopic(4, 0, { opens_at: "2026-06-14T14:00:00Z", closes_at: null }),
    ];

    const summary = summarizeOverview({
      competition: baseCompetition,
      topics,
      classes: [],
      participants: emptyParticipants({ not_registered: 0, not_started: 2, working: 18, finished: 0 }),
      rounds: [],
      now,
    });

    expect(summary.order).toBe("separately");
    expect(summary.openTopics.map((t) => t.topic.position)).toEqual([2, 3]);
    expect(summary.prevTopic?.topic.position).toBe(1);
    expect(summary.nextHeldTopic?.topic.position).toBe(4);
    expect(summary.slowestTopic).toBeUndefined();
    expect(summary.topicsWithUploads).toBe(3);
  });

  it("identifies slowestTopic once every topic has at least one upload", () => {
    const topics = [makeTopic(1, 18), makeTopic(2, 9), makeTopic(3, 15)];

    const summary = summarizeOverview({
      competition: baseCompetition,
      topics,
      classes: [],
      participants: emptyParticipants({ not_registered: 0, not_started: 0, working: 20, finished: 0 }),
      rounds: [],
      now,
    });

    expect(summary.slowestTopic?.topic.position).toBe(2);
    expect(summary.slowestTopic?.pct).toBe(45);
  });
});

describe("extendDeadline", () => {
  it("adds minutes to a future closing time", () => {
    expect(extendDeadline("2026-06-14T16:00:00.000Z", 15, now)).toBe("2026-06-14T16:15:00.000Z");
  });

  it("extends from now if the closing timestamp has just passed", () => {
    expect(extendDeadline("2026-06-14T11:59:00.000Z", 15, now)).toBe("2026-06-14T12:15:00.000Z");
  });
});

describe("segmentFill", () => {
  it("keeps partial progress between 1 and segments - 1", () => {
    expect(segmentFill(1, 100, 24)).toEqual({ segments: 24, filled: 1 });
    expect(segmentFill(99, 100, 24)).toEqual({ segments: 24, filled: 23 });
    expect(segmentFill(100, 100, 24)).toEqual({ segments: 24, filled: 24 });
    expect(segmentFill(0, 24, 24)).toEqual({ segments: 24, filled: 0 });
  });
});

describe("segmentStatusCounts", () => {
  it("leaves at least one empty segment while participants remain unstarted", () => {
    const result = segmentStatusCounts({ finished: 19, working: 4, rest: 1 }, 24);

    expect(result.segments).toBe(24);
    expect(result.finished + result.working).toBeLessThan(result.segments);
    expect(result.finished).toBeGreaterThan(0);
    expect(result.working).toBeGreaterThan(0);
  });
});
