import type { Class } from "@/api/classes.ts";
import type { Division } from "@/api/divisions.ts";
import type { Juror, JurorAssignment, JurorBallot } from "@/api/jurors.ts";
import type { Round } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { roundLabel } from "@/lib/rounds.ts";

export type AssignmentOption = {
  readonly key: string;
  readonly label: string;
  readonly assignment: JurorAssignment;
};

export type RoundOptionGroup = {
  readonly round: Round;
  readonly label: string;
  readonly options: ReadonlyArray<AssignmentOption>;
};

export const optionKey = (a: {
  round_id: string;
  topic_id?: string | null;
  class_id?: string | null;
  division_id?: string | null;
}) => `${a.round_id}:${a.topic_id ?? ""}:${a.class_id ?? ""}:${a.division_id ?? ""}`;

export const ballotOptionKey = (ballot: JurorBallot, rounds: ReadonlyArray<Round>): string => {
  const round = rounds.find((entry) => entry.id === ballot.round_id);

  if (round && round.split_by === "none") {
    return optionKey({ round_id: ballot.round_id });
  }

  return optionKey(ballot);
};

export const buildOptionGroups = (opts: {
  readonly rounds: ReadonlyArray<Round>;
  readonly topics: ReadonlyArray<Topic>;
  readonly classes: ReadonlyArray<Class>;
  readonly divisions: ReadonlyArray<Division>;
}): Array<RoundOptionGroup> => {
  const sortedTopics = [...opts.topics].sort((a, b) => a.position - b.position);
  const names = { topics: opts.topics, classes: opts.classes, divisions: opts.divisions, rounds: opts.rounds };

  return opts.rounds
    .filter((round) => round.voters === "jury")
    .map((round) => {
      const label = roundLabel(round, names);

      if (round.split_by === "topic") {
        return {
          round,
          label,
          options: sortedTopics.map((topic) => {
            const assignment: JurorAssignment = { round_id: round.id, topic_id: topic.id };

            return {
              key: optionKey(assignment),
              label: `${topic.position}. ${topic.name}`,
              assignment,
            };
          }),
        };
      }

      if (round.split_by === "class") {
        return {
          round,
          label,
          options: opts.classes.map((entry) => {
            const assignment: JurorAssignment = { round_id: round.id, class_id: entry.id };

            return {
              key: optionKey(assignment),
              label: entry.name,
              assignment,
            };
          }),
        };
      }

      if (round.split_by === "division") {
        return {
          round,
          label,
          options: opts.divisions.map((entry) => {
            const assignment: JurorAssignment = { round_id: round.id, division_id: entry.id };

            return {
              key: optionKey(assignment),
              label: entry.name,
              assignment,
            };
          }),
        };
      }

      const assignment: JurorAssignment = { round_id: round.id };

      return {
        round,
        label,
        options: [{ key: optionKey(assignment), label, assignment }],
      };
    });
};

export const ballotSliceName = (
  ballot: JurorBallot,
  names: {
    readonly topics: ReadonlyArray<Topic>;
    readonly classes: ReadonlyArray<Class>;
    readonly divisions: ReadonlyArray<Division>;
    readonly rounds?: ReadonlyArray<Round> | undefined;
  },
): string => {
  const round = names.rounds?.find((entry) => entry.id === ballot.round_id);

  if (round && round.source_round_id) {
    return roundLabel(round, names);
  }

  if (ballot.topic_id) {
    const topic = names.topics.find((t) => t.id === ballot.topic_id);

    return topic ? `${topic.position}. ${topic.name}` : "Topic";
  }

  if (ballot.class_id) {
    return names.classes.find((c) => c.id === ballot.class_id)?.name ?? "Class";
  }

  if (ballot.division_id) {
    return names.divisions.find((d) => d.id === ballot.division_id)?.name ?? "Division";
  }

  return round ? roundLabel(round, names) : ballot.target === "series" ? "Series jury" : "Jury";
};

export const ballotSliceId = (ballot: JurorBallot): string | undefined =>
  ballot.topic_id ?? ballot.class_id ?? ballot.division_id ?? undefined;

export const summarizeSelected = (
  selectedKeys: ReadonlyArray<string>,
  groups: ReadonlyArray<RoundOptionGroup>,
): string => {
  const selectedSet = new Set(selectedKeys);
  const parts: Array<string> = [];

  for (const group of groups) {
    const count = group.options.filter((opt) => selectedSet.has(opt.key)).length;

    if (count === 0) {
      continue;
    }

    if (group.round.split_by === "topic") {
      parts.push(`${count} ${count === 1 ? "topic" : "topics"}`);
    } else if (group.round.split_by === "class") {
      parts.push(`${count} ${count === 1 ? "class" : "classes"}`);
    } else if (group.round.split_by === "division") {
      parts.push(`${count} ${count === 1 ? "division" : "divisions"}`);
    } else {
      parts.push(group.label);
    }
  }

  if (parts.length === 0) {
    return "No assignments selected yet";
  }

  return `1 personal link · ${parts.join(", ")}`;
};

export const summarizeJurorBallots = (ballots: ReadonlyArray<JurorBallot>): string => {
  if (ballots.length === 0) {
    return "No assignments";
  }

  const topics = ballots.filter((b) => b.topic_id !== null).length;
  const classes = ballots.filter((b) => b.class_id !== null).length;
  const divisions = ballots.filter((b) => b.division_id !== null).length;
  const other = ballots.length - topics - classes - divisions;

  const parts: Array<string> = [];

  if (topics > 0) {
    parts.push(`${topics} ${topics === 1 ? "topic" : "topics"}`);
  }

  if (classes > 0) {
    parts.push(`${classes} ${classes === 1 ? "class" : "classes"}`);
  }

  if (divisions > 0) {
    parts.push(`${divisions} ${divisions === 1 ? "division" : "divisions"}`);
  }

  if (other > 0) {
    parts.push(`${other} ${other === 1 ? "round" : "rounds"}`);
  }

  return parts.join(" · ");
};

export const filterJurors = (jurors: ReadonlyArray<Juror>, query: string): ReadonlyArray<Juror> => {
  const normalized = query.trim().toLowerCase();

  if (!normalized) {
    return jurors;
  }

  return jurors.filter(
    (juror) => juror.name.toLowerCase().includes(normalized) || juror.email.toLowerCase().includes(normalized),
  );
};

export const resolveSelectedJuror = (jurors: ReadonlyArray<Juror>, selectedJurorId: string | null): Juror | null => {
  if (jurors.length === 0) {
    return null;
  }

  if (selectedJurorId) {
    const match = jurors.find((juror) => juror.id === selectedJurorId);

    if (match) {
      return match;
    }
  }

  return jurors[0] ?? null;
};
