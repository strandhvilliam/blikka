export type TopicStatus = "done" | "open" | "locked" | "missed";

type Competition<T> = {
  opensAt: Date | null;
  closesAt: Date | null;
  topicsInSequence: boolean;
  minutesPerTopic: number | null;
  topics: ReadonlyArray<T>;
};

const earliest = (a: Date | null, b: Date | null) => {
  if (a && b) {
    return a < b ? a : b;
  }

  return a ?? b;
};

const latest = (a: Date, b: Date) => (a > b ? a : b);

export type ClassRange = { firstPosition: number; topicCount: number };

export const availableTopics = <
  T extends { id: string; position: number; opensAt: Date | null; closesAt: Date | null },
>(
  competition: Competition<T>,
  participant: { createdAt: Date; class: ClassRange | null },
  submissions: ReadonlyArray<{ topicId: string; createdAt: Date }>,
  now: Date,
): Array<T & { status: TopicStatus; opensAt: Date | null; closesAt: Date | null }> => {
  const submittedAt = new Map(submissions.map((submission) => [submission.topicId, submission.createdAt]));
  let startsAt: Date | null = participant.createdAt;
  const topics = [];

  const range = participant.class;

  const inClass = range
    ? competition.topics.filter(
        (topic) => topic.position >= range.firstPosition && topic.position < range.firstPosition + range.topicCount,
      )
    : competition.topics;

  for (const topic of inClass) {
    const opensAt =
      competition.opensAt && (topic.opensAt ? latest(topic.opensAt, competition.opensAt) : competition.opensAt);

    const closesAt = earliest(topic.closesAt, competition.closesAt);
    const unlocksAt: Date | null = opensAt && startsAt && latest(opensAt, startsAt);

    const timeUp =
      unlocksAt && competition.minutesPerTopic !== null
        ? new Date(unlocksAt.getTime() + competition.minutesPerTopic * 60_000)
        : null;

    const deadline = earliest(timeUp, closesAt);
    const submitted = submittedAt.get(topic.id);
    let status: TopicStatus;

    if (submitted) {
      status = "done";
    } else if (closesAt && closesAt <= now) {
      status = "missed";
    } else if (!unlocksAt || unlocksAt > now) {
      status = "locked";
    } else if (deadline && deadline <= now) {
      status = "missed";
    } else {
      status = "open";
    }

    topics.push({
      ...topic,
      status,
      opensAt:
        status === "locked" && unlocksAt && opensAt && unlocksAt.getTime() === opensAt.getTime() ? opensAt : null,
      closesAt: status === "open" || status === "done" ? deadline : null,
    });

    if (competition.topicsInSequence) {
      startsAt = unlocksAt && earliest(submitted ?? null, deadline);
    }
  }

  return topics;
};
