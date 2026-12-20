import type { Class } from "@/api/classes.ts";
import type { Result, Round, RoundRanking, RoundScope } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";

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
