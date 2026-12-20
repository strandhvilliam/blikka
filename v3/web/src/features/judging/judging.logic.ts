import type { Class } from "@/api/classes.ts";
import type { Result, Round, RoundRanking, RoundScope } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";
import { describeShortlist, roundState, type ScopeNames } from "@/lib/rounds.ts";

export type VotingStyle = "pick_one" | "rank_top" | "pick_favorite" | "pick_many";

export type ShortlistConfig = {
  readonly shortlist_size: number;
  readonly ranking: RoundRanking;
};

export const votingStyleFromRound = (round: {
  readonly shortlist_size: number;
  readonly ranking: RoundRanking;
}): VotingStyle => {
  if (round.shortlist_size === 1) {
    return "pick_one";
  }

  if (round.ranking === "ranked") {
    return "rank_top";
  }

  if (round.ranking === "favorite") {
    return "pick_favorite";
  }

  return "pick_many";
};

export const shortlistConfigFromStyle = (style: VotingStyle, pickCount: number): ShortlistConfig => {
  if (style === "pick_one") {
    return { shortlist_size: 1, ranking: "none" };
  }

  const clamped = Math.max(2, Math.min(100, Math.round(pickCount) || 3));

  if (style === "rank_top") {
    return { shortlist_size: clamped, ranking: "ranked" };
  }

  if (style === "pick_favorite") {
    return { shortlist_size: clamped, ranking: "favorite" };
  }

  return { shortlist_size: clamped, ranking: "none" };
};

export const suggestRoundName = (opts: {
  readonly voters: "jury" | "participants";
  readonly scope: RoundScope;
  readonly topicId: string | null;
  readonly classId: string | null;
  readonly topics: ReadonlyArray<Pick<Topic, "id" | "name" | "position">>;
  readonly classes: ReadonlyArray<Pick<Class, "id" | "name">>;
  readonly isTiebreaker?: boolean | undefined;
}): string => {
  if (opts.scope === "custom") {
    return opts.isTiebreaker ? "Tiebreaker" : "Follow-up round";
  }

  if (opts.scope === "topic" && opts.topicId) {
    const topic = opts.topics.find((item) => item.id === opts.topicId);

    return topic ? `${topic.position}. ${topic.name}` : "Topic round";
  }

  if (opts.scope === "class" && opts.classId) {
    const entryClass = opts.classes.find((item) => item.id === opts.classId);

    return entryClass ? `${entryClass.name} series` : "Series round";
  }

  return opts.voters === "participants" ? "Participant vote" : "All photos";
};

export const uncoveredTopics = (
  topics: ReadonlyArray<Topic>,
  rounds: ReadonlyArray<Pick<Round, "voters" | "scope" | "topic_id">>,
): Array<Topic> => {
  const covered = new Set<string>();

  for (const round of rounds) {
    if (round.voters === "jury" && round.scope === "topic" && round.topic_id) {
      covered.add(round.topic_id);
    }
  }

  return topics.filter((topic) => !covered.has(topic.id));
};

export const uncoveredClasses = (
  classes: ReadonlyArray<Class>,
  rounds: ReadonlyArray<Pick<Round, "voters" | "scope" | "class_id">>,
): Array<Class> => {
  const covered = new Set<string>();

  for (const round of rounds) {
    if (round.voters === "jury" && round.scope === "class" && round.class_id) {
      covered.add(round.class_id);
    }
  }

  return classes.filter((item) => !covered.has(item.id));
};

export const filterResultsByJuror = (results: ReadonlyArray<Result>, jurorId: string | null): Array<Result> => {
  if (!jurorId) {
    return [...results];
  }

  return results
    .map((item) => {
      const jurorVotes = item.juror_votes.filter((vote) => vote.juror_id === jurorId);

      return {
        ...item,
        picks: jurorVotes.length,
        top_picks: jurorVotes.filter((vote) => vote.rank === 1).length,
        juror_votes: jurorVotes,
      };
    })
    .sort((a, b) => {
      const rankA = a.juror_votes[0]?.rank ?? 9999;
      const rankB = b.juror_votes[0]?.rank ?? 9999;

      return b.picks - a.picks || rankA - rankB || a.number - b.number;
    });
};

export const progressBucketCount = (total: number, cap = 20): number => {
  if (total <= 0) {
    return 0;
  }

  return Math.min(total, cap);
};

export const progressFilledBuckets = (done: number, total: number, cap = 20): number => {
  const count = progressBucketCount(total, cap);

  if (count === 0 || done <= 0) {
    return 0;
  }

  if (done >= total) {
    return count;
  }

  return Math.max(1, Math.round((done / total) * count));
};

// mock: seeded Picsum photo stands in until signed R2 image URLs are returned on results.
export const resultThumbUrl = (submissionId: string | null, participantId: string): string =>
  `https://picsum.photos/seed/${submissionId ?? participantId}/320/240`;

export const jurorInitials = (name: string): string => {
  const parts = name.trim().split(/\s+/).filter(Boolean);

  if (parts.length >= 2) {
    return `${parts[0]!.charAt(0)}${parts[parts.length - 1]!.charAt(0)}`.toUpperCase();
  }

  return name.trim().slice(0, 2).toUpperCase() || "?";
};

export type JudgingWorkspace =
  | { readonly mode: "peer-setup" }
  | {
      readonly mode: "peer-round";
      readonly activeRound: Round;
      readonly rounds: ReadonlyArray<Round>;
    }
  | {
      readonly mode: "ledger";
      readonly uncoveredTopics: ReadonlyArray<Topic>;
    };

export const pickActivePeerRound = (
  rounds: ReadonlyArray<Round>,
  selectedRoundId: string | null,
  now: Date,
): Round | null => {
  if (rounds.length === 0) {
    return null;
  }

  if (selectedRoundId) {
    const selected = rounds.find((round) => round.id === selectedRoundId);

    if (selected) {
      return selected;
    }
  }

  return (
    rounds.find((round) => roundState(round, now) === "Open") ??
    rounds.find((round) => roundState(round, now) === "Draft") ??
    rounds[rounds.length - 1] ??
    null
  );
};

export const resolveJudgingWorkspace = (input: {
  readonly topics: ReadonlyArray<Topic>;
  readonly classesCount: number;
  readonly jurorsCount: number;
  readonly rounds: ReadonlyArray<Round>;
  readonly selectedRoundId: string | null;
  readonly now: Date;
}): JudgingWorkspace => {
  const isSingleScope = input.topics.length <= 1 && input.classesCount === 0;
  const hasJury = input.jurorsCount > 0 || input.rounds.some((round) => round.voters === "jury");

  if (!isSingleScope || hasJury) {
    return {
      mode: "ledger",
      uncoveredTopics: uncoveredTopics(input.topics, input.rounds),
    };
  }

  const activeRound = pickActivePeerRound(input.rounds, input.selectedRoundId, input.now);

  if (!activeRound) {
    return { mode: "peer-setup" };
  }

  return { mode: "peer-round", activeRound, rounds: input.rounds };
};

export const resultRanks = (
  results: ReadonlyArray<Pick<Result, "picks" | "top_picks">>,
  ranked: boolean,
): Array<number> => {
  const ranks: Array<number> = [];

  for (let i = 0; i < results.length; i++) {
    const current = results[i];
    const previous = i > 0 ? results[i - 1] : undefined;

    const tiedWithPrevious =
      current !== undefined &&
      previous !== undefined &&
      current.picks > 0 &&
      current.picks === previous.picks &&
      (!ranked || current.top_picks === previous.top_picks);

    ranks.push(tiedWithPrevious ? (ranks[i - 1] ?? 1) : i + 1);
  }

  return ranks;
};

export type ResultSelection = {
  readonly selectedIds: Array<string>;
  readonly lastSelectedId: string;
};

export const toggleResultSelection = (opts: {
  readonly orderedIds: ReadonlyArray<string>;
  readonly selectedIds: ReadonlyArray<string>;
  readonly lastSelectedId: string | null;
  readonly targetId: string;
  readonly shift: boolean;
}): ResultSelection => {
  const { orderedIds, selectedIds, lastSelectedId, targetId, shift } = opts;
  const selected = new Set(selectedIds);

  if (shift && lastSelectedId !== null) {
    const start = orderedIds.indexOf(lastSelectedId);
    const end = orderedIds.indexOf(targetId);

    if (start >= 0 && end >= 0) {
      const from = Math.min(start, end);
      const to = Math.max(start, end);
      const adding = !selected.has(targetId);

      for (let i = from; i <= to; i++) {
        const id = orderedIds[i];

        if (id !== undefined) {
          if (adding) {
            selected.add(id);
          } else {
            selected.delete(id);
          }
        }
      }

      return {
        selectedIds: orderedIds.filter((id) => selected.has(id)),
        lastSelectedId: targetId,
      };
    }
  }

  if (selected.has(targetId)) {
    selected.delete(targetId);
  } else {
    selected.add(targetId);
  }

  return {
    selectedIds: orderedIds.filter((id) => selected.has(id)),
    lastSelectedId: targetId,
  };
};

export const roundSummaryText = (
  round: Pick<
    Round,
    "scope" | "target" | "topic_id" | "class_id" | "division_id" | "entries" | "shortlist_size" | "ranking"
  >,
  names: ScopeNames,
): string => {
  const pluralNoun = round.target === "series" ? "series" : "photos";
  const noun = round.target === "series" ? "series" : round.entries === 1 ? "photo" : "photos";
  let scope: string;

  if (round.scope === "topic") {
    const topic = round.topic_id ? names.topics.find((item) => item.id === round.topic_id) : undefined;

    scope = topic
      ? round.entries > 0
        ? `${round.entries} ${noun} in ${topic.name}`
        : topic.name
      : round.entries > 0
        ? `${round.entries} ${noun}`
        : "topic photos";
  } else if (round.scope === "class") {
    const entryClass = round.class_id ? names.classes.find((item) => item.id === round.class_id) : undefined;

    scope = entryClass
      ? round.entries > 0
        ? `${round.entries} ${entryClass.name} series`
        : `${entryClass.name} series`
      : round.entries > 0
        ? `${round.entries} series`
        : "class series";
  } else if (round.scope === "custom") {
    scope = round.entries > 0 ? `${round.entries} selected ${noun}` : `selected ${pluralNoun}`;
  } else {
    scope = round.entries > 0 ? `all ${round.entries} ${noun}` : `all ${pluralNoun}`;
  }

  const division = round.division_id ? names.divisions.find((item) => item.id === round.division_id) : undefined;
  const qualifier = division ? ` (${division.name})` : "";

  return `${describeShortlist(round)} from ${scope}${qualifier}`;
};
