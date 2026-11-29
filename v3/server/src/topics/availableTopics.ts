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

// When each topic opens and closes for one participant. Only a write moves these: a submission, or an organizer changing
// the event's or a topic's times. Time passing doesn't, which is why they can be stored (ADR-0012).
export const topicWindows = <T extends { id: string; position: number; opensAt: Date | null; closesAt: Date | null }>(
  competition: Competition<T>,
  participant: { createdAt: Date; registeredAt?: Date | null; class: ClassRange | null },
  submissions: ReadonlyArray<{ topicId: string; createdAt: Date }>,
) => {
  const submittedAt = new Map(submissions.map((submission) => [submission.topicId, submission.createdAt]));
  let startsAt: Date | null = participant.registeredAt ?? participant.createdAt;
  const windows = [];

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
    const submitted = submittedAt.get(topic.id) ?? null;

    windows.push({ topic, opensAt, closesAt, unlocksAt, deadline, submitted });

    if (competition.topicsInSequence) {
      startsAt = unlocksAt && earliest(submitted, deadline);
    }
  }

  return windows;
};

export type TopicWindow = ReturnType<typeof topicWindows>[number];

export const statusAt = (window: TopicWindow, now: Date): TopicStatus => {
  const { closesAt, unlocksAt, deadline } = window;

  if (window.submitted) {
    return "done";
  }

  if (closesAt && closesAt <= now) {
    return "missed";
  }

  if (!unlocksAt || unlocksAt > now) {
    return "locked";
  }

  if (deadline && deadline <= now) {
    return "missed";
  }

  return "open";
};

// The moment nothing is left to do: every topic submitted or missed. Null while a topic not yet submitted has no
// deadline, so it can still be done whenever.
export const finishesAt = (windows: ReadonlyArray<TopicWindow>) => {
  const ends = windows.map((window) => window.submitted ?? (window.unlocksAt ? window.deadline : window.closesAt));

  if (ends.length === 0 || ends.includes(null)) {
    return null;
  }

  return new Date(Math.max(...ends.map((end) => end!.getTime())));
};

export const availableTopics = <
  T extends { id: string; position: number; opensAt: Date | null; closesAt: Date | null },
>(
  competition: Competition<T>,
  participant: { createdAt: Date; registeredAt?: Date | null; class: ClassRange | null },
  submissions: ReadonlyArray<{ topicId: string; createdAt: Date }>,
  now: Date,
): Array<T & { status: TopicStatus; opensAt: Date | null; closesAt: Date | null }> =>
  topicWindows(competition, participant, submissions).map((window) => {
    const status = statusAt(window, now);
    const { opensAt, unlocksAt, deadline } = window;

    return {
      ...window.topic,
      status,
      opensAt:
        status === "locked" && unlocksAt && opensAt && unlocksAt.getTime() === opensAt.getTime() ? opensAt : null,
      closesAt: status === "open" || status === "done" ? deadline : null,
    };
  });
