import { formatDistanceStrict } from "date-fns";
import * as Match from "effect/Match";
import type { Class } from "@/api/classes.ts";
import type { Competition, CompetitionOverview } from "@/api/competitions.ts";
import type { ParticipantList, Submission } from "@/api/participants.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { position } from "@/lib/format.ts";
import { formatReference } from "@/lib/reference.ts";
import { roundState } from "@/lib/rounds.ts";
import { clock } from "@/lib/timeZone.ts";
import { type MockRoomPhoto, type UploadPaceBucket, mockMarathonSnapshot, mockRoomSnapshot } from "./overviewMock.ts";
import type { OverviewSummary } from "./PublishedOverview.logic.ts";

export type OverviewDataSource = "live" | "sample";

export type AttentionRow = {
  id: string;
  participantId?: string | undefined;
  reference: string;
  name: string;
  issue: string;
  detail: string;
  timeAgo: string;
  severity: "critical" | "warning";
};

export type TopicRow = {
  id: string;
  position: number;
  name: string;
  done: number;
  eligible: number;
  pct: number;
};

export type ClassRow = {
  id: string;
  name: string;
  finished: number;
  participants: number;
  pct: number;
  errors?: number | undefined;
};

export type RoundRow = {
  id: string;
  name: string;
  voted: number;
  entries: number;
  state: "Open" | "Draft" | "Closed";
  note: string;
};

export type MarathonOverviewModel = {
  checkedIn: number;
  expectedParticipants: number;
  finished: number;
  working: number;
  notStarted: number;
  photosReceived: number;
  expectedPhotos: number;
  uploadRatePerMin: number;
  attentionCount: number;
  attention: ReadonlyArray<AttentionRow>;
  topics: ReadonlyArray<TopicRow>;
  classes: ReadonlyArray<ClassRow>;
  rounds: ReadonlyArray<RoundRow>;
  pace: ReadonlyArray<UploadPaceBucket>;
};

export type RoomArrivalRow = {
  id: string;
  reference: string;
  name: string;
  timeAgo: string;
};

export type RoomWaitingRow = {
  id: string;
  reference: string;
  name: string;
  joinedAgo: string;
};

export type RoomOverviewModel = {
  themeName: string;
  joined: number;
  uploaded: number;
  waiting: number;
  uploadPct: number;
  recentUploads: ReadonlyArray<RoomArrivalRow>;
  waitingList: ReadonlyArray<RoomWaitingRow>;
  photos: ReadonlyArray<MockRoomPhoto>;
  voting: {
    hasRound: boolean;
    voted: number;
    eligible: number;
    pct: number;
    closesIn: string;
    tiedAtTop: boolean;
    topScore: number;
    pendingVoters: ReadonlyArray<{ id: string; reference: string; name: string }>;
  };
};

function shortAgo(iso: string | null, now: Date) {
  if (!iso) {
    return "just now";
  }

  return formatDistanceStrict(new Date(iso), now, { addSuffix: true })
    .replace(" seconds", "s")
    .replace(" second", "s")
    .replace(" minutes", "m")
    .replace(" minute", "m")
    .replace(" hours", "h")
    .replace(" hour", "h")
    .replace(" days", "d")
    .replace(" day", "d");
}

function fullName(first: string, last: string) {
  return `${first} ${last}`.trim();
}

type ValidationIssueCode = CompetitionOverview["validation_issues"][number]["code"];

function validationIssueLabel(code: ValidationIssueCode): string {
  return Match.value(code).pipe(
    Match.when("outside_timeframe", () => "Outside window"),
    Match.when("clock_offset_suspected", () => "Clock offset"),
    Match.when("out_of_order", () => "Out of order"),
    Match.when("multiple_devices", () => "Multiple cameras"),
    Match.when("device_missing_on_some", () => "Missing camera info"),
    Match.when("editing_software", () => "Editing software"),
    Match.when("xmp_edited", () => "Edited metadata"),
    Match.when("ai_generated_marker", () => "AI-generated marker"),
    Match.when("modified_after_capture", () => "Modified after capture"),
    Match.when("dimension_mismatch", () => "Dimensions changed"),
    Match.when("duplicate_photo", () => "Duplicate photo"),
    Match.when("missing_exif", () => "Missing EXIF"),
    Match.when("missing_timestamp", () => "Missing timestamp"),
    Match.when("resolution_too_low", () => "Low resolution"),
    Match.when("format_not_allowed", () => "Disallowed format"),
    Match.when("rapid_fire", () => "Rapid fire"),
    Match.exhaustive,
  );
}

export function buildMarathonOverviewModel(input: {
  source: OverviewDataSource;
  competition: Competition;
  overview?: CompetitionOverview | undefined;
  topics: ReadonlyArray<Topic>;
  classes: ReadonlyArray<Class>;
  participants: ParticipantList;
  rounds: ReadonlyArray<Round>;
  summary: OverviewSummary;
  now: Date;
}): MarathonOverviewModel {
  const { source, competition, overview, topics, classes, participants, rounds, summary, now } = input;

  if (source === "sample") {
    const mock = mockMarathonSnapshot({ competitionId: competition.id, topics, classes });

    const attention: Array<AttentionRow> = mock.flagged.map((item) => ({
      id: item.id,
      reference: formatReference(competition, Number(item.reference)),
      name: item.participantName,
      issue: Match.value(item.kind).pipe(
        Match.when("window", () => "Outside window"),
        Match.when("exif", () => "Missing EXIF"),
        Match.when("sequence", () => "Out of order"),
        Match.orElse(() => "Bib mismatch"),
      ),
      detail: item.detail,
      timeAgo: item.timeAgo,
      severity: item.kind === "window" || item.kind === "reference" ? "critical" : "warning",
    }));

    const topicRows: Array<TopicRow> = mock.topics.map((topic) => ({
      id: topic.id,
      position: topic.position,
      name: topic.name,
      done: topic.done,
      eligible: topic.eligible,
      pct: topic.pct,
    }));

    const classRows: Array<ClassRow> = mock.classes.map((entry) => ({
      id: entry.id,
      name: entry.name,
      finished: entry.finished,
      participants: entry.participants,
      pct: entry.pct,
      errors: entry.errors,
    }));

    const roundRows: Array<RoundRow> = [
      { id: "sample-r-1", name: "24h Overall series", voted: 4, entries: 5, state: "Open", note: "Closes 19:00" },
      { id: "sample-r-2", name: "12h Overall series", voted: 3, entries: 5, state: "Open", note: "Closes 19:00" },
      {
        id: "sample-r-3",
        name: `${position(mock.topics[0]?.position ?? 1)} ${mock.topics[0]?.name ?? "Morning Light"}`,
        voted: 5,
        entries: 5,
        state: "Closed",
        note: "Done",
      },
      {
        id: "sample-r-4",
        name: `${position(mock.topics[1]?.position ?? 2)} ${mock.topics[1]?.name ?? "Reflections"}`,
        voted: 2,
        entries: 5,
        state: "Open",
        note: "Closes 19:00",
      },
      { id: "sample-r-5", name: "Youth Best photo", voted: 0, entries: 5, state: "Draft", note: "Not open" },
    ];

    return {
      checkedIn: mock.metrics.checkedIn,
      expectedParticipants: mock.metrics.expectedParticipants,
      finished: mock.metrics.finished,
      working: mock.metrics.working,
      notStarted: mock.metrics.notStarted,
      photosReceived: mock.metrics.photosReceived,
      expectedPhotos: mock.metrics.expectedPhotos,
      uploadRatePerMin: mock.metrics.uploadRatePerMin,
      attentionCount: mock.metrics.validationErrors,
      attention,
      topics: topicRows,
      classes: classRows,
      rounds: roundRows,
      pace: mock.pace,
    };
  }

  const attention: Array<AttentionRow> = [];
  const listedParticipants = new Set<string>();

  for (const issue of overview?.validation_issues ?? []) {
    if (attention.length >= 6) {
      break;
    }

    listedParticipants.add(issue.participant_id);
    const label = validationIssueLabel(issue.code);

    attention.push({
      id: issue.id,
      participantId: issue.participant_id,
      reference: formatReference(competition, issue.reference),
      name: fullName(issue.first_name, issue.last_name),
      issue: label,
      detail: label,
      timeAgo: shortAgo(issue.created_at, now),
      severity: issue.severity,
    });
  }

  let operationalAttentionCount = 0;

  for (const person of participants.items) {
    if (attention.length >= 6) {
      break;
    }

    if (listedParticipants.has(person.id)) {
      continue;
    }

    if (person.open_until && person.status !== "finished") {
      const minsLeft = Math.round((new Date(person.open_until).getTime() - now.getTime()) / 60_000);

      if (minsLeft > 0 && minsLeft <= 20) {
        operationalAttentionCount += 1;
        listedParticipants.add(person.id);
        attention.push({
          id: person.id,
          participantId: person.id,
          reference: formatReference(competition, person.reference),
          name: fullName(person.first_name, person.last_name),
          issue: `${minsLeft}m left`,
          detail: "Current topic timer expiring soon",
          timeAgo: `closes ${clock(person.open_until, competition.time_zone)}`,
          severity: "critical",
        });

        continue;
      }
    }

    if (person.status === "not_started" && person.registered_at) {
      operationalAttentionCount += 1;
      listedParticipants.add(person.id);
      attention.push({
        id: person.id,
        participantId: person.id,
        reference: formatReference(competition, person.reference),
        name: fullName(person.first_name, person.last_name),
        issue: "No uploads yet",
        detail: `Checked in ${shortAgo(person.registered_at, now)}`,
        timeAgo: shortAgo(person.registered_at, now),
        severity: "warning",
      });
    }
  }

  const topicRows: Array<TopicRow> = summary.topicProgress.map((entry) => ({
    id: entry.topic.id,
    position: entry.topic.position,
    name: entry.topic.name,
    done: entry.done,
    eligible: entry.eligible,
    pct: entry.pct,
  }));

  const overviewClassById = new Map((overview?.classes ?? []).map((entry) => [entry.id, entry]));

  const classRows: Array<ClassRow> = classes.map((entry) => {
    const liveClass = overviewClassById.get(entry.id);
    const total = liveClass?.participants ?? entry.participants;
    const finished = liveClass?.finished ?? 0;

    return {
      id: entry.id,
      name: entry.name,
      finished,
      participants: total,
      pct: total > 0 ? Math.round((finished / total) * 100) : 0,
      errors: liveClass?.flag_count ?? 0,
    };
  });

  const roundRows: Array<RoundRow> = rounds.map((round) => {
    const state = roundState(round, now);

    return {
      id: round.id,
      name: round.name,
      voted: round.voted,
      entries: round.entries,
      state,
      note: Match.value(state).pipe(
        Match.when("Open", () =>
          round.closes_at ? `Closes ${clock(round.closes_at, competition.time_zone)}` : "Open",
        ),
        Match.when("Closed", () => "Done"),
        Match.when("Draft", () => "Draft"),
        Match.exhaustive,
      ),
    };
  });

  const expectedParticipants = summary.registered + summary.notRegistered;
  const openFindingsCount = overview?.open_findings_count ?? 0;

  return {
    checkedIn: summary.registered,
    expectedParticipants,
    finished: summary.finished,
    working: summary.working,
    notStarted: summary.notStarted,
    photosReceived: summary.totalPhotos,
    expectedPhotos: summary.expectedPhotos,
    uploadRatePerMin: overview?.upload_rate_per_min ?? 0,
    attentionCount: openFindingsCount + operationalAttentionCount,
    attention,
    topics: topicRows,
    classes: classRows,
    rounds: roundRows,
    pace: overview?.pace ?? [],
  };
}

export function buildRoomOverviewModel(input: {
  source: OverviewDataSource;
  competition: Competition;
  overview?: CompetitionOverview | undefined;
  topics: ReadonlyArray<Topic>;
  participants: ParticipantList;
  submissions?: ReadonlyArray<Submission> | undefined;
  rounds: ReadonlyArray<Round>;
  summary: OverviewSummary;
  now: Date;
}): RoomOverviewModel {
  const { source, competition, overview, topics, participants, submissions = [], rounds, summary, now } = input;

  if (source === "sample") {
    const mock = mockRoomSnapshot({
      competitionId: competition.id,
      competitionName: competition.name,
      topics,
    });

    return {
      themeName: mock.themeName,
      joined: mock.joined,
      uploaded: mock.uploaded,
      waiting: mock.waiting,
      uploadPct: mock.uploadPct,
      recentUploads: mock.recentPhotos.slice(0, 5).map((photo) => ({
        id: photo.id,
        reference: photo.reference,
        name: photo.participantName,
        timeAgo: photo.timeAgo,
      })),
      waitingList: mock.waitingParticipants,
      photos: mock.recentPhotos,
      voting: {
        hasRound: true,
        voted: mock.peerVote.voted,
        eligible: mock.peerVote.eligible,
        pct: mock.peerVote.pct,
        closesIn: mock.peerVote.closesIn,
        tiedAtTop: mock.peerVote.tiedAtTop,
        topScore: mock.peerVote.topScore,
        pendingVoters: [
          { id: "sample-pv-1", reference: "014", name: "Clara Sund" },
          { id: "sample-pv-2", reference: "022", name: "Emil Strand" },
          { id: "sample-pv-3", reference: "031", name: "Henrik Norr" },
          { id: "sample-pv-4", reference: "048", name: "Maya Lind" },
          { id: "sample-pv-5", reference: "051", name: "Erik Nyström" },
        ],
      },
    };
  }

  const joined = summary.registered;
  const uploaded = summary.finished + summary.working;
  const waiting = summary.notStarted;
  const uploadPct = joined > 0 ? Math.round((uploaded / joined) * 100) : 0;
  const livePeer = overview?.peer_voting ?? null;

  const peerRound =
    (livePeer ? rounds.find((round) => round.id === livePeer.round_id) : undefined) ??
    rounds.find((round) => round.voters === "participants" && round.status === "open") ??
    rounds.find((round) => round.voters === "participants");

  const eligible =
    livePeer?.eligible ?? (peerRound ? Math.max(peerRound.eligible_voters, peerRound.entries, joined) : joined);

  const voted = livePeer?.voted ?? peerRound?.voted ?? 0;

  const waitingList: Array<RoomWaitingRow> = [];

  for (const person of participants.items) {
    if (person.status === "not_started") {
      waitingList.push({
        id: person.id,
        reference: formatReference(competition, person.reference),
        name: fullName(person.first_name, person.last_name),
        joinedAgo: shortAgo(person.registered_at, now),
      });
    }

    if (waitingList.length >= 6) {
      break;
    }
  }

  const participantById = new Map(participants.items.map((person) => [person.id, person]));

  const livePhotos: Array<MockRoomPhoto> = [];

  for (const submission of submissions) {
    if (!submission.photo?.thumb_url || !submission.photo.view_url) {
      continue;
    }

    const person = participantById.get(submission.participant_id);
    const exif = submission.photo.exif;
    const camera = exif?.camera ?? [exif?.make, exif?.model].filter(Boolean).join(" ") ?? "";

    const settingParts = [
      exif?.focal_length ? `${Math.round(exif.focal_length)}mm` : null,
      exif?.aperture ? `f/${exif.aperture}` : null,
      exif?.shutter_speed ?? null,
      exif?.iso ? `ISO ${exif.iso}` : null,
    ].filter((part): part is string => Boolean(part));

    livePhotos.push({
      id: submission.id,
      reference: person ? formatReference(competition, person.reference) : "",
      participantName: person ? fullName(person.first_name, person.last_name) : "",
      camera,
      settings: settingParts.join(" · "),
      timeAgo: shortAgo(submission.created_at, now),
      thumbUrl: submission.photo.thumb_url,
      fullUrl: submission.photo.view_url,
    });
  }

  return {
    themeName: topics[0]?.name ?? competition.name,
    joined,
    uploaded,
    waiting,
    uploadPct,
    recentUploads: summary.recent.map((person) => ({
      id: person.id,
      reference: formatReference(competition, person.reference),
      name: fullName(person.first_name, person.last_name),
      timeAgo: shortAgo(person.last_submitted_at, now),
    })),
    waitingList,
    photos: livePhotos,
    voting: {
      hasRound: Boolean(livePeer || peerRound),
      voted,
      eligible,
      pct: eligible > 0 ? Math.round((voted / eligible) * 100) : 0,
      closesIn: peerRound?.closes_at ? `closes ${clock(peerRound.closes_at, competition.time_zone)}` : "No timer",
      tiedAtTop: livePeer?.tied_at_top ?? false,
      topScore: livePeer?.top_score ?? 0,
      pendingVoters: (livePeer?.pending_voters ?? []).map((voter) => ({
        id: voter.id,
        reference: formatReference(competition, voter.reference),
        name: fullName(voter.first_name, voter.last_name),
      })),
    },
  };
}
