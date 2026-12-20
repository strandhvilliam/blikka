import type { Class } from "@/api/classes.ts";
import type { Competition } from "@/api/competitions.ts";
import type { Topic } from "@/api/topics.ts";
import { competitionStatus } from "@/lib/competitionStatus.ts";
import { duration, plural } from "@/lib/format.ts";
import { clock, formatIn, zoneName } from "@/lib/timeZone.ts";
import { closingCopy } from "./OverviewShared.ts";
import type { ClassRow, MarathonOverviewModel, RoomOverviewModel } from "./OverviewSheets.logic.ts";

export type OverviewPhase = "draft" | "upcoming" | "live" | "closed";

export type OverviewPhaseOverride = "auto" | OverviewPhase;

export type ClockParts = {
  readonly hours: string;
  readonly minutes: string;
  readonly seconds: string;
};

export type ClockReadout = {
  readonly phase: OverviewPhase;
  readonly statusTone: "draft" | "upcoming" | "live" | "closed";
  readonly statusLabel: string;
  readonly parts: ClockParts | null;
  readonly headline: string | null;
  readonly label: string;
  readonly detail: string;
  readonly windowLine: string;
  readonly zone: string;
  readonly progress: { readonly done: number; readonly total: number; readonly pct: number } | null;
  readonly closesSoon: boolean;
};

export type ReadinessCheck = {
  readonly id: string;
  readonly label: string;
  readonly detail: string;
  readonly done: boolean;
  readonly required: boolean;
  readonly target: "topics" | "window" | "classes" | "participants" | "publish";
};

export type IslandClassRow = ClassRow & {
  readonly topicCount: number | null;
  readonly errors: number;
};

const HOUR_MS = 60 * 60_000;
const DAY_MS = 24 * HOUR_MS;

const pad2 = (value: number) => String(Math.max(0, Math.floor(value))).padStart(2, "0");

export function formatClockParts(ms: number): ClockParts {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  return {
    hours: pad2(hours),
    minutes: pad2(minutes),
    seconds: pad2(seconds),
  };
}

export function formatMultiDaySpan(ms: number): string {
  const totalHours = Math.max(1, Math.floor(ms / HOUR_MS));
  const days = Math.floor(totalHours / 24);
  const hours = totalHours % 24;

  return hours > 0 ? `${plural(days, "day")} ${hours}h` : plural(days, "day");
}

export function deriveOverviewPhase(
  competition: Pick<Competition, "published_at" | "opens_at" | "closes_at">,
  now: Date,
): OverviewPhase {
  const status = competitionStatus(competition, now);

  if (status === "Draft") {
    return "draft";
  }

  if (status === "Upcoming") {
    return "upcoming";
  }

  return status === "Live" ? "live" : "closed";
}

export function deriveClockReadout(input: {
  readonly competition: Pick<Competition, "published_at" | "opens_at" | "closes_at" | "time_zone">;
  readonly phase: OverviewPhase;
  readonly now: Date;
  readonly mode: "operations" | "room";
  readonly sample: boolean;
  readonly hasOpenRounds: boolean;
}): ClockReadout {
  const { competition, phase, now, mode, sample, hasOpenRounds } = input;
  const zone = zoneName(competition.time_zone);

  if (phase === "draft") {
    const windowLine = competition.opens_at
      ? competition.closes_at
        ? `${formatIn(competition.opens_at, competition.time_zone)} – ${clock(competition.closes_at, competition.time_zone)}`
        : `Opens ${formatIn(competition.opens_at, competition.time_zone)}`
      : "Not scheduled";

    return {
      phase,
      statusTone: "draft",
      statusLabel: "Draft",
      parts: null,
      headline: competition.opens_at ? clock(competition.opens_at, competition.time_zone) : "Opens manually",
      label: competition.opens_at ? "Scheduled start" : "Schedule",
      detail: `${windowLine}, ${zone}`,
      windowLine,
      zone,
      progress: null,
      closesSoon: false,
    };
  }

  if (phase === "upcoming") {
    const effectiveOpens =
      competition.opens_at ?? (sample ? new Date(now.getTime() + (2 * 60 + 14) * 60_000 + 38_000).toISOString() : null);

    if (!effectiveOpens) {
      return {
        phase,
        statusTone: "upcoming",
        statusLabel: "Upcoming",
        parts: null,
        headline: "Opens manually",
        label: "Ready to open",
        detail: `Published, ${zone}`,
        windowLine: "Opens manually",
        zone,
        progress: null,
        closesSoon: false,
      };
    }

    const diffMs = Math.max(0, new Date(effectiveOpens).getTime() - now.getTime());
    const showClock = diffMs < 48 * HOUR_MS;
    const windowLine = `Opens ${formatIn(effectiveOpens, competition.time_zone)}`;

    return {
      phase,
      statusTone: "upcoming",
      statusLabel: "Upcoming",
      parts: showClock ? formatClockParts(diffMs) : null,
      headline: showClock ? null : formatMultiDaySpan(diffMs),
      label: "Opens in",
      detail: `${formatIn(effectiveOpens, competition.time_zone)}, ${zone}`,
      windowLine,
      zone,
      progress: null,
      closesSoon: false,
    };
  }

  if (phase === "live") {
    const sampleClosesMs = mode === "room" ? 14 * 60_000 + 22_000 : (6 * 60 + 42) * 60_000 + 18_000;
    const sampleOpensMs = mode === "room" ? 45 * 60_000 : (17 * 60 + 18) * 60_000;

    const effectiveCloses =
      competition.closes_at && new Date(competition.closes_at).getTime() > now.getTime()
        ? competition.closes_at
        : sample
          ? new Date(now.getTime() + sampleClosesMs).toISOString()
          : null;

    const effectiveOpens =
      competition.opens_at && new Date(competition.opens_at).getTime() <= now.getTime()
        ? competition.opens_at
        : sample
          ? new Date(now.getTime() - sampleOpensMs).toISOString()
          : null;

    if (effectiveCloses) {
      const remainingMs = Math.max(0, new Date(effectiveCloses).getTime() - now.getTime());
      const showClock = remainingMs < 48 * HOUR_MS;
      const closeInfo = closingCopy(effectiveCloses, competition.time_zone, now);

      let progress: ClockReadout["progress"] = null;

      if (effectiveOpens) {
        const totalMs = Math.max(1, new Date(effectiveCloses).getTime() - new Date(effectiveOpens).getTime());
        const elapsedMs = Math.min(totalMs, Math.max(0, now.getTime() - new Date(effectiveOpens).getTime()));
        const pct = Math.min(100, Math.max(0, Math.round((elapsedMs / totalMs) * 100)));

        progress = { done: elapsedMs, total: totalMs, pct };
      }

      const windowLine = closeInfo.detail ? `Closes ${clock(effectiveCloses, competition.time_zone)}` : closeInfo.short;

      return {
        phase,
        statusTone: "live",
        statusLabel: "Live",
        parts: showClock ? formatClockParts(remainingMs) : null,
        headline: showClock ? null : formatMultiDaySpan(remainingMs),
        label: "Time remaining",
        detail: `${windowLine}, ${zone}`,
        windowLine,
        zone,
        progress,
        closesSoon: remainingMs < DAY_MS,
      };
    }

    if (effectiveOpens) {
      const elapsedMs = Math.max(0, now.getTime() - new Date(effectiveOpens).getTime());
      const showClock = elapsedMs < 48 * HOUR_MS;

      return {
        phase,
        statusTone: "live",
        statusLabel: "Live",
        parts: showClock ? formatClockParts(elapsedMs) : null,
        headline: showClock ? null : `${formatMultiDaySpan(elapsedMs)} open`,
        label: "Elapsed",
        detail: `No closing deadline, ${zone}`,
        windowLine: "No closing deadline",
        zone,
        progress: null,
        closesSoon: false,
      };
    }

    return {
      phase,
      statusTone: "live",
      statusLabel: "Live",
      parts: null,
      headline: "Open now",
      label: "Submissions",
      detail: `No closing deadline, ${zone}`,
      windowLine: "No closing deadline",
      zone,
      progress: null,
      closesSoon: false,
    };
  }

  const closedLabel = hasOpenRounds ? "Judging open" : "Submissions closed";

  let closedDetail = "Window ended";

  if (competition.opens_at && competition.closes_at) {
    const mins = Math.max(
      1,
      Math.round((new Date(competition.closes_at).getTime() - new Date(competition.opens_at).getTime()) / 60_000),
    );

    closedDetail = `Ran ${duration(mins)}, closed ${clock(competition.closes_at, competition.time_zone)}`;
  } else if (competition.closes_at) {
    closedDetail = `Closed ${formatIn(competition.closes_at, competition.time_zone)}`;
  }

  return {
    phase,
    statusTone: "closed",
    statusLabel: hasOpenRounds ? "Judging" : "Closed",
    parts: null,
    headline: closedLabel,
    label: hasOpenRounds ? "Voting in progress" : "Window ended",
    detail: closedDetail,
    windowLine: closedDetail,
    zone,
    progress: null,
    closesSoon: false,
  };
}

export function buildReadinessChecks(input: {
  readonly phase: OverviewPhase;
  readonly mode: "operations" | "room";
  readonly topicsCount: number;
  readonly classesCount: number;
  readonly hasSchedule: boolean;
  readonly published: boolean;
}): ReadonlyArray<ReadinessCheck> {
  const { mode, topicsCount, classesCount, hasSchedule, published } = input;

  const checks: Array<ReadinessCheck> = [
    {
      id: "topics",
      label: mode === "room" ? "Add a topic" : "Add topics",
      detail:
        topicsCount === 0
          ? "Required before publishing"
          : mode === "room"
            ? "Topic ready"
            : plural(topicsCount, "topic") + " ready",
      done: topicsCount > 0,
      required: true,
      target: "topics",
    },
    {
      id: "window",
      label: "Submission window",
      detail: hasSchedule ? "Schedule set" : "Opens manually unless scheduled",
      done: hasSchedule,
      required: false,
      target: "window",
    },
  ];

  if (mode === "operations") {
    checks.push({
      id: "classes",
      label: "Competition classes",
      detail:
        classesCount > 0
          ? plural(classesCount, "class", "classes") + " configured"
          : "Optional, e.g. 24h, 12h, or Youth",
      done: classesCount > 0,
      required: false,
      target: "classes",
    });
  }

  checks.push({
    id: "publish",
    label: "Publish event",
    detail: published ? "Participant page is live" : "Only your organization can see drafts",
    done: published,
    required: true,
    target: "publish",
  });

  return checks;
}

export function enrichClassRows(
  rows: ReadonlyArray<ClassRow>,
  classes: ReadonlyArray<Class>,
  sampleErrors: ReadonlyArray<number>,
): ReadonlyArray<IslandClassRow> {
  const byId = new Map(classes.map((entry) => [entry.id, entry]));

  return rows.map((row, index) => ({
    ...row,
    topicCount: byId.get(row.id)?.topic_count ?? null,
    errors: row.errors ?? sampleErrors[index] ?? 0,
  }));
}

export function applyPhasePreviewToMarathon(
  base: MarathonOverviewModel,
  phase: OverviewPhase,
  overrideActive: boolean,
  realTopics: ReadonlyArray<Topic>,
  realClasses: ReadonlyArray<Class>,
): MarathonOverviewModel {
  if (!overrideActive) {
    return base;
  }

  if (phase === "draft") {
    return {
      checkedIn: 0,
      expectedParticipants: 0,
      finished: 0,
      working: 0,
      notStarted: 0,
      photosReceived: 0,
      expectedPhotos: 0,
      uploadRatePerMin: 0,
      attentionCount: 0,
      attention: [],
      topics: [],
      classes: [],
      rounds: [],
      pace: [],
    };
  }

  if (phase === "upcoming") {
    const topics =
      base.topics.length > 0
        ? base.topics.map((topic) => ({ ...topic, done: 0, pct: 0 }))
        : realTopics.map((topic) => ({
            id: topic.id,
            position: topic.position,
            name: topic.name,
            done: 0,
            eligible: 0,
            pct: 0,
          }));

    const classes =
      base.classes.length > 0
        ? base.classes.map((entry) => ({ ...entry, finished: 0, pct: 0, errors: 0 }))
        : realClasses.map((entry) => ({
            id: entry.id,
            name: entry.name,
            finished: 0,
            participants: entry.participants,
            pct: 0,
            errors: 0,
          }));

    const previewCheckedIn = Math.min(base.checkedIn, 148);

    return {
      ...base,
      checkedIn: previewCheckedIn,
      finished: 0,
      working: 0,
      notStarted: previewCheckedIn,
      photosReceived: 0,
      uploadRatePerMin: 0,
      attentionCount: 0,
      attention: [],
      topics,
      classes,
      rounds: base.rounds.map((round) => ({ ...round, state: "Draft", voted: 0, note: "Not open" })),
      pace: [],
    };
  }

  return base;
}

export function applyPhasePreviewToRoom(
  base: RoomOverviewModel,
  phase: OverviewPhase,
  overrideActive: boolean,
): RoomOverviewModel {
  if (!overrideActive) {
    return base;
  }

  if (phase === "draft") {
    return {
      ...base,
      joined: 0,
      uploaded: 0,
      waiting: 0,
      uploadPct: 0,
      recentUploads: [],
      waitingList: [],
      photos: [],
      voting: {
        ...base.voting,
        hasRound: false,
        voted: 0,
        eligible: 0,
        pct: 0,
        tiedAtTop: false,
        pendingVoters: [],
      },
    };
  }

  if (phase === "upcoming") {
    return {
      ...base,
      joined: Math.min(base.joined, 18),
      uploaded: 0,
      waiting: Math.min(base.joined, 18),
      uploadPct: 0,
      recentUploads: [],
      photos: [],
      voting: {
        ...base.voting,
        voted: 0,
        pct: 0,
        tiedAtTop: false,
        pendingVoters: [],
      },
    };
  }

  return base;
}
