import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Participant, ParticipantList } from "@/api/participants.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { roundState } from "@/lib/rounds.ts";
import { type TopicOrder, topicOrder } from "@/lib/topicOrder.ts";
import { topicWindow } from "@/lib/topicWindow.ts";

export type EventStage = "before" | "live" | "closed" | "judging" | "after";

export type WindowState = "before" | "live" | "closed";

export type TopicProgress = {
  topic: Topic;
  eligible: number;
  done: number;
  pct: number;
  timing: ReturnType<typeof topicWindow>;
};

export type OverviewSummary = {
  stage: EventStage;
  windowState: WindowState;
  order: TopicOrder;
  registered: number;
  notRegistered: number;
  notStarted: number;
  working: number;
  finished: number;
  finishPct: number;
  totalPhotos: number;
  expectedPhotos: number;
  topicProgress: ReadonlyArray<TopicProgress>;
  topicsWithUploads: number;
  slowestTopic: TopicProgress | undefined;
  openTopics: ReadonlyArray<TopicProgress>;
  prevTopic: TopicProgress | undefined;
  nextHeldTopic: TopicProgress | undefined;
  openRounds: ReadonlyArray<Round>;
  draftRounds: ReadonlyArray<Round>;
  closedRounds: ReadonlyArray<Round>;
  recent: ReadonlyArray<Participant>;
};

export function deriveWindowState(
  competition: Pick<Competition, "published_at" | "opens_at" | "closes_at">,
  now: Date,
): WindowState {
  const status = competitionStatus(competition, now);

  if (status === "Upcoming" || status === "Draft") {
    return "before";
  }

  return status === "Live" ? "live" : "closed";
}

export function deriveEventStage(
  competition: Pick<Competition, "published_at" | "opens_at" | "closes_at">,
  rounds: ReadonlyArray<Pick<Round, "opens_at" | "closes_at">>,
  now: Date,
): EventStage {
  const status = competitionStatus(competition, now);

  if (status === "Upcoming" || status === "Draft") {
    return "before";
  }

  if (status === "Live") {
    return "live";
  }

  let hasOpen = false;
  let hasClosed = false;
  let hasDraft = false;

  for (const round of rounds) {
    const state = roundState(round, now);

    if (state === "Open") {
      hasOpen = true;
    } else if (state === "Closed") {
      hasClosed = true;
    } else {
      hasDraft = true;
    }
  }

  // Stay in judging if any round is open, or if some have closed while another draft round waits to open.
  if (hasOpen || (hasClosed && hasDraft)) {
    return "judging";
  }

  if (hasClosed) {
    return "after";
  }

  return "closed";
}

export function computeTopicProgress(
  topics: ReadonlyArray<Topic>,
  classes: ReadonlyArray<Class>,
  registered: number,
  competition: Pick<Competition, "opens_at" | "closes_at">,
  now: Date,
): ReadonlyArray<TopicProgress> {
  return topics.map((topic) => {
    let classEligible = 0;

    for (const entry of classes) {
      if (topic.position >= entry.first_position && topic.position < entry.first_position + entry.topic_count) {
        classEligible += entry.participants;
      }
    }

    const eligible = Math.max(classEligible > 0 ? classEligible : registered, topic.submissions);
    const done = topic.submissions;
    const pct = eligible > 0 ? Math.min(100, Math.round((done / eligible) * 100)) : 0;

    return {
      topic,
      eligible,
      done,
      pct,
      timing: topicWindow(topic, competition, now),
    };
  });
}

function compareByCloseSoonest(a: Round, b: Round) {
  if (a.closes_at && b.closes_at) {
    return a.closes_at.localeCompare(b.closes_at);
  }

  if (a.closes_at) {
    return -1;
  }

  if (b.closes_at) {
    return 1;
  }

  return a.name.localeCompare(b.name);
}

export function summarizeOverview(input: {
  competition: Competition;
  topics: ReadonlyArray<Topic>;
  classes: ReadonlyArray<Class>;
  participants: ParticipantList;
  rounds: ReadonlyArray<Round>;
  now: Date;
}): OverviewSummary {
  const { competition, topics, classes, participants, rounds, now } = input;
  const { not_registered, not_started, working, finished } = participants.statuses;
  const registered = not_started + working + finished;
  const order = topicOrder(competition, topics);
  const windowState = deriveWindowState(competition, now);
  const stage = deriveEventStage(competition, rounds, now);
  const topicProgress = computeTopicProgress(topics, classes, registered, competition, now);
  const totalPhotos = topics.reduce((sum, topic) => sum + topic.submissions, 0);
  const expectedPhotos = topicProgress.reduce((sum, entry) => sum + entry.eligible, 0);
  const finishPct = registered > 0 ? Math.round((finished / registered) * 100) : 0;

  let topicsWithUploads = 0;
  let slowestCandidate: TopicProgress | undefined;

  for (const entry of topicProgress) {
    if (entry.done > 0) {
      topicsWithUploads += 1;
    }

    if (entry.eligible > 0 && (!slowestCandidate || entry.pct < slowestCandidate.pct)) {
      slowestCandidate = entry;
    }
  }

  // Only call out a lagging topic once every topic has received at least one upload.
  const slowestTopic =
    topicProgress.length > 1 &&
    topicsWithUploads === topicProgress.length &&
    slowestCandidate &&
    slowestCandidate.pct < 100
      ? slowestCandidate
      : undefined;

  const openTopics: Array<TopicProgress> = [];
  let lastOpenIndex = -1;
  let lastClosedIndex = -1;

  for (let i = 0; i < topicProgress.length; i += 1) {
    const entry = topicProgress[i]!;

    if (entry.timing.state === "open") {
      openTopics.push(entry);
      lastOpenIndex = i;
    } else if (entry.timing.state === "closed") {
      lastClosedIndex = i;
    }
  }

  const prevTopic = order === "separately" && lastClosedIndex >= 0 ? topicProgress[lastClosedIndex] : undefined;

  const nextHeldTopic =
    order === "separately"
      ? topicProgress.find((entry, index) => index > lastOpenIndex && entry.timing.state === "not-open")
      : undefined;

  const openRounds: Array<Round> = [];
  const draftRounds: Array<Round> = [];
  const closedRounds: Array<Round> = [];

  for (const round of rounds) {
    const state = roundState(round, now);

    if (state === "Open") {
      openRounds.push(round);
    } else if (state === "Closed") {
      closedRounds.push(round);
    } else {
      draftRounds.push(round);
    }
  }

  openRounds.sort(compareByCloseSoonest);

  const recent = participants.items.filter((person) => person.last_submitted_at !== null).slice(0, 4);

  return {
    stage,
    windowState,
    order,
    registered,
    notRegistered: not_registered,
    notStarted: not_started,
    working,
    finished,
    finishPct,
    totalPhotos,
    expectedPhotos,
    topicProgress,
    topicsWithUploads,
    slowestTopic,
    openTopics,
    prevTopic,
    nextHeldTopic,
    openRounds,
    draftRounds,
    closedRounds,
    recent,
  };
}

export function extendDeadline(closesAt: string, minutes: number, now: Date): string {
  const base = Math.max(new Date(closesAt).getTime(), now.getTime());

  return new Date(base + minutes * 60_000).toISOString();
}

export function segmentFill(done: number, total: number, maxSegments = 24) {
  if (total <= 0) {
    return { segments: 12, filled: 0 };
  }

  const segments = Math.min(total, maxSegments);

  if (done <= 0) {
    return { segments, filled: 0 };
  }

  if (done >= total) {
    return { segments, filled: segments };
  }

  const raw = Math.round((done / total) * segments);

  return { segments, filled: Math.min(segments - 1, Math.max(1, raw)) };
}

export function segmentStatusCounts(counts: { finished: number; working: number; rest: number }, maxSegments = 24) {
  const total = counts.finished + counts.working + counts.rest;

  if (total <= 0) {
    return { segments: 12, finished: 0, working: 0 };
  }

  const segments = Math.min(total, maxSegments);

  if (counts.finished >= total) {
    return { segments, finished: segments, working: 0 };
  }

  let finished = counts.finished > 0 ? Math.max(1, Math.round((counts.finished / total) * segments)) : 0;
  let working = counts.working > 0 ? Math.max(1, Math.round((counts.working / total) * segments)) : 0;

  // Preserve at least one empty segment when someone hasn't started yet.
  const maxActive = counts.rest > 0 ? segments - 1 : segments;

  while (finished + working > maxActive) {
    if (working >= finished && working > (counts.working > 0 ? 1 : 0)) {
      working -= 1;
    } else if (finished > (counts.finished > 0 ? 1 : 0)) {
      finished -= 1;
    } else {
      break;
    }
  }

  return { segments, finished, working };
}
