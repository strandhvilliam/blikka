import type { Participant } from "@/api/participants.ts";
import type { Viewing } from "./exif.ts";

export type TopicStatus = Participant["topics"][number];

export type PhotoLayout = "single" | "2" | "3" | "4";

// One topic gets a dedicated hero stage, two get a balanced pair, and multiples of 3 (that aren't also multiples of 4)
// get 3-up to avoid orphan rows.
export const photoLayoutForTopics = (topicCount: number): PhotoLayout => {
  if (topicCount === 1) {
    return "single";
  }

  if (topicCount === 2) {
    return "2";
  }

  return topicCount > 0 && topicCount % 3 === 0 && topicCount % 4 !== 0 ? "3" : "4";
};

export const formatDuration = (from: Date, to: Date): string => {
  const minutes = Math.max(0, Math.round((to.getTime() - from.getTime()) / 60_000));

  if (minutes < 60) {
    return `${minutes} min`;
  }

  const hours = Math.floor(minutes / 60);
  const remMinutes = minutes % 60;

  if (hours < 24) {
    return remMinutes > 0 ? `${hours} h ${remMinutes} min` : `${hours} h`;
  }

  const days = Math.floor(hours / 24);
  const remHours = hours % 24;

  return remHours > 0 ? `${days} d ${remHours} h` : `${days} d`;
};

export type AdjacentParticipants = {
  readonly position: number;
  readonly total: number;
  readonly prevId: string | null;
  readonly nextId: string | null;
};

export const adjacentParticipants = (
  items: ReadonlyArray<{ readonly id: string }>,
  currentId: string,
  totalCount: number,
): AdjacentParticipants | null => {
  if (items.length <= 1) {
    return null;
  }

  const index = items.findIndex((item) => item.id === currentId);

  if (index === -1) {
    return null;
  }

  return {
    position: index + 1,
    total: Math.max(totalCount, items.length),
    prevId: index > 0 ? (items[index - 1]?.id ?? null) : null,
    nextId: index < items.length - 1 ? (items[index + 1]?.id ?? null) : null,
  };
};

export const stepViewing = (ordered: ReadonlyArray<Viewing>, currentTopicId: string, delta: -1 | 1): Viewing | null => {
  if (ordered.length <= 1) {
    return null;
  }

  const index = ordered.findIndex((entry) => entry.submission.topic_id === currentTopicId);

  if (index === -1) {
    return null;
  }

  const nextIndex = (index + delta + ordered.length) % ordered.length;

  return ordered[nextIndex] ?? null;
};
