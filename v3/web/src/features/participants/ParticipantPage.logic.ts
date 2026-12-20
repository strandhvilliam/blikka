import type { Participant } from "@/api/participants.ts";
import type { Viewing } from "./exif.ts";

export type TopicStatus = Participant["topics"][number];

// Prefer 3 columns when topics divide cleanly by 3 but not 4 (e.g. 6 or 9 topics), avoiding orphan rows.
export const defaultColumnsForTopics = (topicCount: number): "3" | "4" =>
  topicCount > 0 && topicCount % 3 === 0 && topicCount % 4 !== 0 ? "3" : "4";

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

export type VerificationSummary = {
  readonly verifiedAt: Date | null;
  readonly verifiedBy: string;
  readonly round: { readonly name: string; readonly votes: number; readonly shortlisted: boolean } | null;
};

// shortcut: verification, the contact sheet and judging are made up from the
// participant's number and kept in memory, until the Api has them.
export const deriveVerificationSummary = (
  participant: Participant,
  live: boolean,
  verifiedNow: number | null,
): VerificationSummary => {
  const reference = participant.reference;
  const lastAt = participant.last_submitted_at ? new Date(participant.last_submitted_at) : null;
  const finished = participant.status === "finished";

  const seeded =
    finished && lastAt && reference % 3 !== 0 ? new Date(lastAt.getTime() + (8 + (reference % 20)) * 60_000) : null;

  const verifiedAt = seeded ?? (verifiedNow !== null ? new Date(verifiedNow) : null);

  return {
    verifiedAt,
    verifiedBy: verifiedNow !== null ? "You" : (["Ebba Lindqvist", "Omar Haddad", "Sara Nilsson"][reference % 3] ?? ""),
    round: !live && verifiedAt ? { name: "Round 1", votes: reference % 7, shortlisted: reference % 2 === 0 } : null,
  };
};
