import { describe, expect, it } from "bun:test";
import type { Class } from "@/api/classes.ts";
import type { Competition, CompetitionOverview } from "@/api/competitions.ts";
import type { Participant, ParticipantList } from "@/api/participants.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { buildMarathonOverviewModel, buildRoomOverviewModel } from "./OverviewSheets.logic.ts";
import { summarizeOverview } from "./PublishedOverview.logic.ts";

const now = new Date("2026-06-14T12:00:00Z");
const stamp = "2026-06-01T08:00:00Z";

const competition: Competition = {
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
  reference_prefix: null,
  reference_digits: 3,
  reference_mode: "assigned",
  validation_rules: [],
  contact_sheet_config: null,
  created_at: stamp,
  updated_at: stamp,
};

const makeTopic = (position: number, submissions: number): Topic => ({
  id: `topic-${position}`,
  competition_id: competition.id,
  sponsor_id: null,
  name: `Topic ${position}`,
  position,
  opens_at: null,
  closes_at: null,
  submissions,
  created_at: stamp,
  updated_at: stamp,
});

const makeParticipant = (overrides: Partial<Participant>): Participant => ({
  id: "p-1",
  competition_id: competition.id,
  first_name: "Astrid",
  last_name: "Holm",
  email: "astrid@example.com",
  class_id: null,
  division_id: null,
  reference: 12,
  signed_in: true,
  registered_at: "2026-06-14T11:30:00Z",
  terms_accepted_at: "2026-06-14T11:30:00Z",
  organizer_terms_version: null,
  platform_terms_version: "2026-12-21",
  created_at: stamp,
  updated_at: stamp,
  submissions: 0,
  topics: ["open"],
  open_until: null,
  last_submitted_at: null,
  status: "not_started",
  validation_status: "none",
  validation_flag_count: 0,
  note: "",
  note_updated_at: null,
  note_updated_by: null,
  ...overrides,
});

describe("buildMarathonOverviewModel", () => {
  it("flags expiring timers as critical and checked-in zero-upload entrants as warnings in live mode", () => {
    const topics = [makeTopic(1, 2), makeTopic(2, 1)];

    const participants: ParticipantList = {
      items: [
        makeParticipant({
          id: "p-expiring",
          reference: 7,
          first_name: "Karin",
          last_name: "Sjöberg",
          status: "working",
          submissions: 1,
          open_until: "2026-06-14T12:10:00Z",
          last_submitted_at: "2026-06-14T11:45:00Z",
        }),
        makeParticipant({
          id: "p-stuck",
          reference: 14,
          first_name: "Jonas",
          last_name: "Berg",
          status: "not_started",
        }),
        makeParticipant({
          id: "p-done",
          reference: 19,
          first_name: "Maja",
          last_name: "Ek",
          status: "finished",
          submissions: 2,
          last_submitted_at: "2026-06-14T11:55:00Z",
        }),
      ],
      pagination: { total_count: 3, max_page: 1 },
      statuses: { not_registered: 1, not_started: 1, working: 1, finished: 1 },
      validation_statuses: { none: 3, passed: 0, unverified: 0, flagged: 0 },
    };

    const rounds: ReadonlyArray<Round> = [
      {
        id: "r-1",
        competition_id: competition.id,
        name: "Series jury",
        position: 1,
        voters: "jury",
        status: "open",
        target: "series",
        scope: "all",
        shortlist_size: 5,
        ranking: "favorite",
        topic_id: null,
        class_id: null,
        division_id: null,
        source_round_id: null,
        opened_at: "2026-06-14T11:00:00Z",
        closes_at: null,
        closed_at: null,
        entries: 12,
        eligible_voters: 2,
        voted: 4,
        jurors: [],
        created_at: stamp,
        updated_at: stamp,
      },
    ];

    const summary = summarizeOverview({ competition, topics, classes: [], participants, rounds, now });

    const model = buildMarathonOverviewModel({
      source: "live",
      competition,
      topics,
      classes: [],
      participants,
      rounds,
      summary,
      now,
    });

    expect(model.checkedIn).toBe(3);
    expect(model.expectedParticipants).toBe(4);
    expect(model.photosReceived).toBe(3);
    expect(model.finished).toBe(1);
    expect(model.attentionCount).toBe(2);
    expect(model.attention[0]).toMatchObject({ reference: "007", severity: "critical", issue: "10m left" });
    expect(model.attention[1]).toMatchObject({ reference: "014", severity: "warning", issue: "No uploads yet" });
    expect(model.rounds[0]).toMatchObject({ name: "Series jury", state: "Open", voted: 4, entries: 12 });
  });

  it("uses live competition overview for validation flags, class progress, upload rate, and pace", () => {
    const topics = [makeTopic(1, 3), makeTopic(2, 2)];

    const classes: ReadonlyArray<Class> = [
      {
        id: "cls-24h",
        competition_id: competition.id,
        name: "24h",
        description: "",
        first_position: 1,
        topic_count: 2,
        participants: 4,
        created_at: stamp,
        updated_at: stamp,
      },
    ];

    const participants: ParticipantList = {
      items: [
        makeParticipant({
          id: "p-flagged",
          reference: 7,
          first_name: "Karin",
          last_name: "Sjöberg",
          status: "working",
          submissions: 1,
          last_submitted_at: "2026-06-14T11:50:00Z",
          validation_status: "flagged",
          validation_flag_count: 2,
        }),
      ],
      pagination: { total_count: 4, max_page: 1 },
      statuses: { not_registered: 0, not_started: 0, working: 2, finished: 2 },
      validation_statuses: { none: 2, passed: 1, unverified: 0, flagged: 1 },
    };

    const overview: CompetitionOverview = {
      upload_rate_per_min: 1.4,
      pace: [
        { id: "2026-06-14T11:30:00.000Z", label: "13:30", uploads: 5, cumulative: 5, errors: 2, state: "current" },
      ],
      classes: [{ id: "cls-24h", name: "24h", participants: 4, finished: 2, flag_count: 2 }],
      open_findings_count: 9,
      validation_issues: [
        {
          id: "finding-1",
          participant_id: "p-flagged",
          reference: 7,
          first_name: "Karin",
          last_name: "Sjöberg",
          rule: "within_timeframe",
          code: "outside_timeframe",
          severity: "critical",
          created_at: "2026-06-14T11:55:00Z",
        },
      ],
      peer_voting: null,
    };

    const summary = summarizeOverview({ competition, topics, classes, participants, rounds: [], now });

    const model = buildMarathonOverviewModel({
      source: "live",
      competition,
      overview,
      topics,
      classes,
      participants,
      rounds: [],
      summary,
      now,
    });

    expect(model.uploadRatePerMin).toBe(1.4);
    expect(model.pace).toHaveLength(1);
    expect(model.attentionCount).toBe(9);
    expect(model.attention[0]).toMatchObject({
      id: "finding-1",
      participantId: "p-flagged",
      reference: "007",
      issue: "Outside window",
      severity: "critical",
    });
    expect(model.classes).toEqual([{ id: "cls-24h", name: "24h", finished: 2, participants: 4, pct: 50, errors: 2 }]);
  });
});

describe("buildRoomOverviewModel", () => {
  it("lists not_started participants in waitingList and calculates peer vote progress in live mode", () => {
    const topics = [makeTopic(1, 1)];

    const participants: ParticipantList = {
      items: [
        makeParticipant({
          id: "p-in",
          reference: 3,
          first_name: "Maja",
          last_name: "Ek",
          status: "finished",
          submissions: 1,
          last_submitted_at: "2026-06-14T11:58:00Z",
        }),
        makeParticipant({
          id: "p-wait",
          reference: 8,
          first_name: "Maya",
          last_name: "Lind",
          status: "not_started",
        }),
      ],
      pagination: { total_count: 2, max_page: 1 },
      statuses: { not_registered: 0, not_started: 1, working: 0, finished: 1 },
      validation_statuses: { none: 2, passed: 0, unverified: 0, flagged: 0 },
    };

    const rounds: ReadonlyArray<Round> = [
      {
        id: "r-peer",
        competition_id: competition.id,
        name: "Participant vote",
        position: 1,
        voters: "participants",
        status: "open",
        target: "photo",
        scope: "all",
        shortlist_size: 1,
        ranking: "none",
        topic_id: null,
        class_id: null,
        division_id: null,
        source_round_id: null,
        opened_at: "2026-06-14T11:50:00Z",
        closes_at: null,
        closed_at: null,
        entries: 2,
        eligible_voters: 2,
        voted: 1,
        jurors: [],
        created_at: stamp,
        updated_at: stamp,
      },
    ];

    const summary = summarizeOverview({ competition, topics, classes: [], participants, rounds, now });

    const model = buildRoomOverviewModel({
      source: "live",
      competition,
      topics,
      participants,
      rounds,
      summary,
      now,
    });

    expect(model.joined).toBe(2);
    expect(model.uploaded).toBe(1);
    expect(model.waiting).toBe(1);
    expect(model.uploadPct).toBe(50);
    expect(model.waitingList).toHaveLength(1);
    expect(model.waitingList[0]?.reference).toBe("008");
    expect(model.recentUploads).toHaveLength(1);
    expect(model.voting).toMatchObject({ hasRound: true, voted: 1, eligible: 2, pct: 50 });

    const withOverview = buildRoomOverviewModel({
      source: "live",
      competition,
      overview: {
        upload_rate_per_min: 0.4,
        pace: [],
        classes: [],
        open_findings_count: 0,
        validation_issues: [],
        peer_voting: {
          round_id: "r-peer",
          eligible: 5,
          voted: 3,
          tied_at_top: true,
          top_score: 4,
          pending_voters: [{ id: "p-wait", reference: 8, first_name: "Maya", last_name: "Lind" }],
        },
      },
      topics,
      participants,
      rounds,
      summary,
      now,
    });

    expect(withOverview.voting).toMatchObject({
      hasRound: true,
      voted: 3,
      eligible: 5,
      pct: 60,
      tiedAtTop: true,
      topScore: 4,
      pendingVoters: [{ id: "p-wait", reference: "008", name: "Maya Lind" }],
    });
  });
});
