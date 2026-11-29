export type TopicOrder = "all" | "sequence" | "separately";

export const topicOrder = (
  competition: { topics_in_sequence: boolean },
  topics: ReadonlyArray<{ opens_at: string | null }>,
): TopicOrder => {
  if (competition.topics_in_sequence) {
    return "sequence";
  }

  if (topics.some((topic) => topic.opens_at !== null)) {
    return "separately";
  }

  return "all";
};
