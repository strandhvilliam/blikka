import * as Match from "effect/Match";
import type { Class } from "@/api/classes.ts";
import type { Division } from "@/api/divisions.ts";
import type { Juror } from "@/api/jurors.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { roundLabel } from "@/lib/rounds.ts";

export type SliceCoverage = {
  readonly id: string;
  readonly assignmentKey: string;
  readonly label: string;
  readonly assigned: number;
  readonly done: number;
  readonly inProgress: number;
};

export type RoundCoverage = {
  readonly totalSlices: number;
  readonly coveredSlices: number;
  readonly uncoveredLabels: ReadonlyArray<string>;
  readonly slices: ReadonlyArray<SliceCoverage>;
  readonly sliceNoun: "topic" | "class" | "division" | "round";
  readonly assignedJurorCount: number;
  readonly totalBallots: number;
  readonly finishedBallots: number;
};

const sliceKey = (roundId: string, opts: { topicId?: string; classId?: string; divisionId?: string }) =>
  `${roundId}:${opts.topicId ?? ""}:${opts.classId ?? ""}:${opts.divisionId ?? ""}`;

export function roundCoverage(opts: {
  readonly round: Pick<
    Round,
    "id" | "target" | "split_by" | "voters" | "topic_id" | "class_id" | "division_id" | "source_round_id"
  >;
  readonly jurors: ReadonlyArray<Pick<Juror, "id" | "ballots">>;
  readonly topics: ReadonlyArray<Pick<Topic, "id" | "name" | "position">>;
  readonly classes: ReadonlyArray<Pick<Class, "id" | "name">>;
  readonly divisions: ReadonlyArray<Pick<Division, "id" | "name">>;
  readonly rounds?: ReadonlyArray<Pick<Round, "id" | "source_round_id">> | undefined;
}): RoundCoverage {
  const { round, jurors, topics, classes, divisions, rounds } = opts;

  const matchingBallots = jurors.flatMap((juror) =>
    juror.ballots.filter((ballot) => ballot.round_id === round.id).map((ballot) => ({ jurorId: juror.id, ballot })),
  );

  const assignedJurorIds = new Set(matchingBallots.map((item) => item.jurorId));
  const finishedBallots = matchingBallots.filter((item) => item.ballot.submitted_at !== null).length;

  const buildSlices = (
    items: ReadonlyArray<{ readonly id: string; readonly label: string; readonly assignmentKey: string }>,
    getSliceId: (ballot: (typeof matchingBallots)[number]["ballot"]) => string | null,
  ): Array<SliceCoverage> =>
    items.map((item) => {
      let assigned = 0;
      let done = 0;
      let inProgress = 0;

      for (const entry of matchingBallots) {
        if (getSliceId(entry.ballot) !== item.id) {
          continue;
        }

        assigned += 1;

        if (entry.ballot.submitted_at !== null) {
          done += 1;
        } else if (entry.ballot.votes > 0) {
          inProgress += 1;
        }
      }

      return {
        id: item.id,
        assignmentKey: item.assignmentKey,
        label: item.label,
        assigned,
        done,
        inProgress,
      };
    });

  if (round.split_by === "topic") {
    const sorted = [...topics].sort((a, b) => a.position - b.position);

    const slices = buildSlices(
      sorted.map((topic) => ({
        id: topic.id,
        label: `${topic.position}. ${topic.name}`,
        assignmentKey: sliceKey(round.id, { topicId: topic.id }),
      })),
      (ballot) => ballot.topic_id,
    );

    const uncovered = slices.filter((slice) => slice.assigned === 0).map((slice) => slice.label);

    return {
      totalSlices: slices.length,
      coveredSlices: slices.length - uncovered.length,
      uncoveredLabels: uncovered,
      slices,
      sliceNoun: "topic",
      assignedJurorCount: assignedJurorIds.size,
      totalBallots: matchingBallots.length,
      finishedBallots,
    };
  }

  if (round.split_by === "class") {
    const slices = buildSlices(
      classes.map((entry) => ({
        id: entry.id,
        label: entry.name,
        assignmentKey: sliceKey(round.id, { classId: entry.id }),
      })),
      (ballot) => ballot.class_id,
    );

    const uncovered = slices.filter((slice) => slice.assigned === 0).map((slice) => slice.label);

    return {
      totalSlices: slices.length,
      coveredSlices: slices.length - uncovered.length,
      uncoveredLabels: uncovered,
      slices,
      sliceNoun: "class",
      assignedJurorCount: assignedJurorIds.size,
      totalBallots: matchingBallots.length,
      finishedBallots,
    };
  }

  if (round.split_by === "division") {
    const slices = buildSlices(
      divisions.map((entry) => ({
        id: entry.id,
        label: entry.name,
        assignmentKey: sliceKey(round.id, { divisionId: entry.id }),
      })),
      (ballot) => ballot.division_id,
    );

    const uncovered = slices.filter((slice) => slice.assigned === 0).map((slice) => slice.label);

    return {
      totalSlices: slices.length,
      coveredSlices: slices.length - uncovered.length,
      uncoveredLabels: uncovered,
      slices,
      sliceNoun: "division",
      assignedJurorCount: assignedJurorIds.size,
      totalBallots: matchingBallots.length,
      finishedBallots,
    };
  }

  const covered = matchingBallots.length > 0 ? 1 : 0;

  return {
    totalSlices: 1,
    coveredSlices: covered,
    uncoveredLabels: covered === 1 ? [] : [roundLabel(round, { topics, classes, divisions, rounds })],
    slices: [],
    sliceNoun: "round",
    assignedJurorCount: assignedJurorIds.size,
    totalBallots: matchingBallots.length,
    finishedBallots,
  };
}

export function formatUncoveredWarning(coverage: RoundCoverage): string | null {
  const missing = coverage.uncoveredLabels.length;

  if (missing === 0) {
    return null;
  }

  if (coverage.assignedJurorCount === 0 || coverage.sliceNoun === "round") {
    return "No jurors assigned yet.";
  }

  const plural =
    coverage.sliceNoun === "class"
      ? missing === 1
        ? "class"
        : "classes"
      : missing === 1
        ? coverage.sliceNoun
        : `${coverage.sliceNoun}s`;

  const preview = coverage.uncoveredLabels.slice(0, 3).join(", ");
  const extra = missing > 3 ? ` +${missing - 3} more` : "";

  return `${missing} ${plural} ${missing === 1 ? "has" : "have"} no juror assigned: ${preview}${extra}`;
}

export type SliceAssigneeStatus = "done" | "in_progress" | "pending";

export type SliceAssignee = {
  readonly id: string;
  readonly name: string;
  readonly initials: string;
  readonly status: SliceAssigneeStatus;
  readonly votes: number;
};

export function jurorInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length === 0) {
    return "?";
  }

  if (parts.length === 1) {
    return parts[0]!.slice(0, 2).toUpperCase();
  }

  return `${parts[0]![0] ?? ""}${parts[parts.length - 1]![0] ?? ""}`.toUpperCase();
}

export function assigneesBySlice(opts: {
  readonly round: Pick<Round, "id" | "split_by">;
  readonly jurors: ReadonlyArray<Pick<Juror, "id" | "name" | "ballots">>;
}): ReadonlyMap<string, ReadonlyArray<SliceAssignee>> {
  const { round, jurors } = opts;
  const map = new Map<string, Array<SliceAssignee>>();

  for (const juror of jurors) {
    for (const ballot of juror.ballots) {
      if (ballot.round_id !== round.id) {
        continue;
      }

      const key = Match.value(round.split_by).pipe(
        Match.when("topic", () => ballot.topic_id),
        Match.when("class", () => ballot.class_id),
        Match.when("division", () => ballot.division_id),
        Match.when("none", () => round.id),
        Match.exhaustive,
      );

      if (!key) {
        continue;
      }

      const status: SliceAssigneeStatus =
        ballot.submitted_at !== null ? "done" : ballot.votes > 0 ? "in_progress" : "pending";

      const list = map.get(key) ?? [];

      list.push({
        id: juror.id,
        name: juror.name,
        initials: jurorInitials(juror.name),
        status,
        votes: ballot.votes,
      });

      map.set(key, list);
    }
  }

  return map;
}

export function formatCompactCountdown(closesAt: string | null, nowMs: number): string | null {
  if (!closesAt) {
    return null;
  }

  const remainingMs = new Date(closesAt).getTime() - nowMs;

  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return null;
  }

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (remainingMs >= day) {
    return `${Math.ceil(remainingMs / day)}d left`;
  }

  if (remainingMs >= hour) {
    return `${Math.ceil(remainingMs / hour)}h left`;
  }

  return `${Math.max(1, Math.ceil(remainingMs / minute))}m left`;
}

export function formatClosingCountdown(closesAt: string | null, nowMs: number): string | null {
  if (!closesAt) {
    return null;
  }

  const remainingMs = new Date(closesAt).getTime() - nowMs;

  if (!Number.isFinite(remainingMs) || remainingMs <= 0) {
    return null;
  }

  const minute = 60_000;
  const hour = 60 * minute;
  const day = 24 * hour;

  if (remainingMs >= day) {
    const days = Math.ceil(remainingMs / day);

    return `Closes in ${days} ${days === 1 ? "day" : "days"}`;
  }

  if (remainingMs >= hour) {
    const hours = Math.ceil(remainingMs / hour);

    return `Closes in ${hours} ${hours === 1 ? "hour" : "hours"}`;
  }

  const minutes = Math.max(1, Math.ceil(remainingMs / minute));

  return `Closes in ${minutes} min`;
}
