import type { Class } from "@/api/classes.ts";
import type { Round, RoundBatchItem } from "@/api/rounds.ts";
import type { Topic } from "@/api/topics.ts";

export type JudgingPreset = {
  id: "peer-vote" | "marathon-jury";
  title: string;
  description: string;
  recommended: boolean;
  rounds: Array<RoundBatchItem>;
  topicCount: number;
  seriesCount: number;
  skippedCount: number;
};

const roundKey = (round: {
  target?: "photo" | "series";
  voters: "jury" | "participants";
  topic_id?: string | null;
  class_id?: string | null;
}) => `${round.target ?? "photo"}:${round.voters}:${round.topic_id ?? "*"}:${round.class_id ?? "*"}`;

const trimName = (name: string) => name.slice(0, 100);

export function buildJudgingPresets({
  topics,
  classes,
  rounds,
}: {
  topics: ReadonlyArray<Pick<Topic, "id" | "name" | "position">>;
  classes: ReadonlyArray<Pick<Class, "id" | "name">>;
  rounds: ReadonlyArray<Pick<Round, "target" | "voters" | "topic_id" | "class_id" | "source_round_id">>;
}): Array<JudgingPreset> {
  if (topics.length === 0) {
    return [];
  }

  const existing = new Set(rounds.filter((round) => !round.source_round_id).map((round) => roundKey(round)));

  const sortedTopics = [...topics].sort((a, b) => a.position - b.position);

  const peerPlanned: Array<RoundBatchItem> = sortedTopics.map((topic) => ({
    name: trimName(sortedTopics.length === 1 ? "Participant vote" : `${topic.position}. ${topic.name} vote`),
    target: "photo",
    voters: "participants",
    rules: { method: "pick", max_votes: 1, favorite: false },
    topic_id: topic.id,
  }));

  const peerRemaining = peerPlanned.filter((round) => !existing.has(roundKey(round)));

  const marathonTopicRounds: Array<RoundBatchItem> = sortedTopics.map((topic) => ({
    name: trimName(`${topic.position}. ${topic.name}`),
    target: "photo",
    voters: "jury",
    rules: { method: "pick", max_votes: 10, favorite: true },
    topic_id: topic.id,
  }));

  const marathonSeriesRounds: Array<RoundBatchItem> =
    classes.length > 0
      ? classes.map((entry) => ({
          name: trimName(`${entry.name} series`),
          target: "series",
          voters: "jury",
          rules: { method: "pick", max_votes: 10, favorite: true },
          class_id: entry.id,
        }))
      : [
          {
            name: "Series",
            target: "series",
            voters: "jury",
            rules: { method: "pick", max_votes: 10, favorite: true },
          },
        ];

  const marathonPlanned = [...marathonTopicRounds, ...marathonSeriesRounds];
  const marathonRemaining = marathonPlanned.filter((round) => !existing.has(roundKey(round)));

  const peerPreset: JudgingPreset = {
    id: "peer-vote",
    title: "By-camera peer voting",
    description:
      sortedTopics.length === 1
        ? "Participants vote for 1 favorite photo. Start a tiebreak from Results if first place ties."
        : "Participants vote for 1 favorite photo in each topic. Start tiebreaks from Results when needed.",
    recommended: sortedTopics.length === 1 && classes.length === 0,
    rounds: peerRemaining,
    topicCount: peerRemaining.length,
    seriesCount: 0,
    skippedCount: peerPlanned.length - peerRemaining.length,
  };

  const marathonPreset: JudgingPreset = {
    id: "marathon-jury",
    title: "Marathon jury",
    description:
      classes.length > 0
        ? "One jury shortlist round per topic (pick 10 + favorite) and one contact-sheet series round per class (pick 10 + favorite)."
        : "One jury shortlist round per topic (pick 10 + favorite) and one contact-sheet series round overall (pick 10 + favorite).",
    recommended: sortedTopics.length > 1,
    rounds: marathonRemaining,
    topicCount: marathonRemaining.filter((round) => round.target === "photo").length,
    seriesCount: marathonRemaining.filter((round) => round.target === "series").length,
    skippedCount: marathonPlanned.length - marathonRemaining.length,
  };

  const presets = [peerPreset, marathonPreset];

  return presets.sort((a, b) => Number(b.recommended) - Number(a.recommended));
}
