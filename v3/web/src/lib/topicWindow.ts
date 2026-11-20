type Window = { opens_at: string | null; closes_at: string | null };

export const topicWindow = (topic: Window, competition: Window, now: Date) => {
  const eventOpens = competition.opens_at;
  const eventClosed = competition.closes_at !== null && new Date(competition.closes_at) <= now;
  const topicClosed = topic.closes_at !== null && new Date(topic.closes_at) <= now;

  if (eventClosed || topicClosed) {
    return { state: "closed", closedByTopic: !eventClosed } as const;
  }

  if (!eventOpens || new Date(eventOpens) > now) {
    const opens =
      eventOpens && topic.opens_at && new Date(topic.opens_at) > new Date(eventOpens) ? topic.opens_at : eventOpens;

    return { state: "not-open", opens, held: false } as const;
  }

  if (topic.opens_at && new Date(topic.opens_at) > now) {
    return { state: "not-open", opens: topic.opens_at, held: true } as const;
  }

  return { state: "open" } as const;
};
